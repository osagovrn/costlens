import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type RefObject,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  LockKeyhole,
  MapPin,
  ScanLine,
  Search,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { API_BASE, ApiClientError, geocodeAddress, submitRecord } from '../lib/api';
import {
  AMOUNT_RANGE,
  COUNTRIES,
  QUANTITY_RANGES,
  SUBTYPES,
  citiesForCountry,
  countryName,
  flagEmoji,
  getCity,
  getCountry,
  subtypesForCategory,
} from '../lib/catalog';
import {
  RECEIPT_CATEGORIES,
  changeSubtypeInDraft,
  draftFromParsed,
  emptyDraft,
  normalizeCategory,
  type ReceiptCategory,
  type ReceiptDraft,
} from '../lib/draft';
import { convertCurrencyAmount, parseDecimal, toRub, todayMoscow } from '../lib/format';
import {
  MAX_FILE_BYTES,
  OcrError,
  isAcceptedFile,
  scanReceiptFile,
  type OcrErrorCode,
  type OcrProgress,
} from '../lib/ocr';
import { OCR_LANGUAGES, isOcrLanguage, resolveOcrLanguages } from '../lib/ocrLanguages';
import { redactionSummary, validateAddressClient } from '../lib/privacy';
import type { RecordItem, SubtypeId, Unit } from '../types';
import { LocationPicker } from './LocationPicker';

interface ScannerProps {
  inputRef: RefObject<HTMLInputElement | null>;
  countryId: string;
  cityId: string;
  onRecordAdded: (record: RecordItem | null, recordId: string | null) => void;
  onViewOnMap: (record: RecordItem | null, recordId: string | null) => void;
  onStartRent: () => void;
}

type Phase =
  | { name: 'idle' }
  | { name: 'working'; fileName: string; progress: OcrProgress }
  | { name: 'review' }
  | { name: 'success'; recordId: string; record: RecordItem | null }
  | { name: 'error'; code: OcrErrorCode | 'generic' };

const SCAN_ERROR_KEYS: Record<string, string> = {
  type: 'scan.errorType',
  large: 'scan.errorLarge',
  pdf: 'scan.errorPdf',
  ocr: 'scan.errorOcr',
  empty: 'scan.errorEmpty',
};

const NOTE_KEYS: Record<string, string> = {
  discount: 'review.notes.discount',
  combined: 'review.notes.combined',
  estimatedQuantity: 'review.notes.estimatedQuantity',
  estimatedTotal: 'review.notes.estimatedTotal',
  noQuantity: 'review.notes.noQuantity',
  manual: 'review.notes.manual',
};

function isoDateValid(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function overallProgress(progress: OcrProgress): number {
  if (progress.stage === 'prepare') return 4;
  if (progress.stage === 'model') return Math.round(6 + (progress.progress ?? 0) * 0.16);
  if (progress.stage === 'parsing') return 96;
  const pages = Math.max(1, progress.pages ?? 1);
  const page = Math.max(1, progress.page ?? 1);
  const within = Math.min(100, progress.progress ?? 0) / 100;
  return Math.round(24 + ((page - 1 + within) / pages) * 70);
}

function submitErrorKey(code: string): string {
  if (code === 'DUPLICATE') return 'review.error.duplicate';
  if (code === 'OFFLINE' || code === 'NETWORK_ERROR') return 'review.error.offline';
  if (code === 'RATE_LIMITED') return 'review.error.rate';
  if (code === 'PII_IN_ADDRESS' || code === 'PII_FIELD') return 'review.error.pii';
  if (code === 'OUT_OF_RANGE' || code === 'INVALID_AMOUNT' || code === 'INVALID_QUANTITY') return 'review.error.range';
  if (code === 'OUTSIDE_CITY' || code === 'INVALID_COORDS' || code === 'INVALID_CITY') return 'review.error.location';
  if (code === 'INVALID_AREA' || code === 'INVALID_ROOMS') return 'review.error.areaRooms';
  if (code === 'INVALID_RESIDENTS') return 'review.error.residents';
  if (code === 'TOO_OLD') return 'review.error.oldDate';
  if (code === 'FUTURE_DATE') return 'review.error.futureDate';
  if (code === 'INVALID_DATE' || code === 'INVALID_SUBTYPE') {
    return 'review.error.number';
  }
  return 'review.error.generic';
}

export function Scanner({ inputRef, countryId, cityId, onRecordAdded, onViewOnMap }: ScannerProps) {
  const { t, locale, rates, formatUnitPrice } = useI18n();
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [formError, setFormError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [docLang, setDocLang] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem('costlens_ocr_lang_v1') || 'auto';
      return saved === 'auto' || isOcrLanguage(saved) ? saved : 'auto';
    } catch {
      return 'auto';
    }
  });
  const runIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputId = 'costlens-receipt-file';

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('costlens_ocr_lang_v1', docLang);
    } catch {
      // ignore
    }
  }, [docLang]);

  async function scanFile(file: File) {
    if (!isAcceptedFile(file)) {
      setPhase({ name: 'error', code: 'type' });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setPhase({ name: 'error', code: 'large' });
      return;
    }
    const runId = ++runIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setFormError('');
    setPublishing(false);
    setPhase({ name: 'working', fileName: file.name, progress: { stage: 'prepare' } });
    try {
      const today = todayMoscow();
      const ocrLangs = resolveOcrLanguages(countryId, docLang);
      const result = await scanReceiptFile(
        file,
        ocrLangs,
        today,
        (progress) => {
          if (runId !== runIdRef.current) return;
          setPhase((prev) => (prev.name === 'working' ? { ...prev, progress } : prev));
        },
        controller.signal,
      );
      if (runId !== runIdRef.current) return;
      const next = { ...draftFromParsed(result, cityId, today), pages: result.pages };
      setDraft(next);
      setPhase({ name: 'review' });
    } catch (error) {
      if (runId !== runIdRef.current) return;
      if (error instanceof OcrError && error.code === 'cancelled') return;
      const code = error instanceof OcrError ? error.code : 'ocr';
      setPhase({ name: 'error', code });
    }
  }

  function startManual() {
    const today = todayMoscow();
    setDraft(emptyDraft(cityId, today));
    setFormError('');
    setPublishing(false);
    setPhase({ name: 'review' });
  }

  async function startExample() {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}sample-receipt.png`);
      if (!response.ok) throw new Error('sample fetch failed');
      const blob = await response.blob();
      await scanFile(new File([blob], 'costlens-demo-receipt.png', { type: 'image/png' }));
    } catch {
      setPhase({ name: 'error', code: 'generic' });
    }
  }

  function cancelWorking() {
    runIdRef.current += 1;
    abortRef.current?.abort();
    setPhase({ name: 'idle' });
  }

  function updateDraft(patch: Partial<ReceiptDraft>) {
    setFormError('');
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  function onCategoryChange(value: string) {
    const category = normalizeCategory(value);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            category,
            subtype: '',
            quantity: '',
            suggestions: [],
            suggestionState: 'idle',
          }
        : prev,
    );
    setFormError('');
  }

  function onSubtypeChange(value: string) {
    setDraft((prev) =>
      prev ? changeSubtypeInDraft(prev, value ? (value as SubtypeId) : '') : prev,
    );
    setFormError('');
  }

  function onAddressChange(value: string) {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            address: value,
            lat: null,
            lng: null,
            suggestions: [],
            suggestionState: 'idle',
          }
        : prev,
    );
    setFormError('');
  }

  function onDraftCityChange(value: string) {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            cityId: value,
            lat: null,
            lng: null,
            suggestions: [],
            suggestionState: 'idle',
          }
        : prev,
    );
    setFormError('');
  }

  function onDraftCountryChange(value: string) {
    const country = getCountry(value);
    setDraft((prev) => {
      if (!prev) return prev;
      const previousCountry = getCountry(getCity(prev.cityId).countryId);
      let nextAmount = prev.amount;
      const amount = parseDecimal(prev.amount);
      if (previousCountry.id !== country.id && amount != null) {
        const converted = convertCurrencyAmount(amount, previousCountry.currency, country.currency, rates);
        if (Number.isFinite(converted)) nextAmount = String(Math.round(converted * 100) / 100);
      }
      return {
        ...prev,
        cityId: country.defaultCityId,
        amount: nextAmount,
        address: '',
        lat: null,
        lng: null,
        suggestions: [],
        suggestionState: 'idle',
      };
    });
    setFormError('');
  }

  async function handleFindAddress() {
    if (!draft || draft.suggestionState === 'loading') return;
    const checked = validateAddressClient(draft.address);
    if (!checked.ok) {
      setFormError(t(checked.reason === 'pii' ? 'review.error.pii' : 'review.error.required'));
      return;
    }
    setFormError('');
    updateDraft({ address: checked.value, suggestionState: 'loading', suggestions: [] });
    try {
      const suggestions = await geocodeAddress(checked.value, draft.cityId);
      setDraft((prev) =>
        prev && prev.address === checked.value && prev.cityId === draft.cityId
          ? {
              ...prev,
              suggestions,
              suggestionState: suggestions.length ? 'done' : 'empty',
            }
          : prev,
      );
    } catch {
      setDraft((prev) =>
        prev && prev.address === checked.value
          ? { ...prev, suggestions: [], suggestionState: 'unavailable' }
          : prev,
      );
    }
  }

  function selectSuggestion(label: string, lat: number, lng: number) {
    setDraft((prev) =>
      prev
        ? { ...prev, address: label, lat, lng, suggestions: [], suggestionState: 'idle' }
        : prev,
    );
    setFormError('');
  }

  async function handlePublish(event: FormEvent) {
    event.preventDefault();
    if (!draft || publishing) return;
    setFormError('');
    if (!API_BASE) {
      setFormError(t('review.error.offline'));
      return;
    }
    const category = draft.category;
    const subtype = draft.subtype;
    const checkedAddress = validateAddressClient(draft.address);
    if (!category || !subtype || !subtypesForCategory(category).includes(subtype)) {
      setFormError(t('review.error.required'));
      return;
    }
    if (!checkedAddress.ok) {
      setFormError(t(checkedAddress.reason === 'pii' ? 'review.error.pii' : 'review.error.required'));
      return;
    }
    if (draft.lat == null || draft.lng == null) {
      setFormError(t('review.error.location'));
      return;
    }
    const amount = parseDecimal(draft.amount);
    const quantity = parseDecimal(draft.quantity);
    if (amount == null || quantity == null) {
      setFormError(t('review.error.number'));
      return;
    }
    if (!isoDateValid(draft.date)) {
      setFormError(t('review.error.number'));
      return;
    }
    const spec = SUBTYPES[subtype];
    const [minQuantity, maxQuantity] = QUANTITY_RANGES[spec.unit];
    const draftCurrency = getCountry(getCity(draft.cityId).countryId).currency;
    const amountRub = toRub(amount, draftCurrency, rates);
    if (!Number.isFinite(amountRub)) {
      setFormError(t('review.error.number'));
      return;
    }
    const normalized = amountRub / quantity;
    if (
      amount < AMOUNT_RANGE[0] ||
      amount > AMOUNT_RANGE[1] ||
      quantity < minQuantity ||
      quantity > maxQuantity ||
      normalized < spec.range[0] ||
      normalized > spec.range[1]
    ) {
      setFormError(t('review.error.range'));
      return;
    }
    if (!draft.consent) {
      setFormError(t('review.error.required'));
      return;
    }
    let areaM2: number | undefined;
    let rooms: number | undefined;
    let residents: number | undefined;
    if (category === 'utilities') {
      if (draft.areaM2.trim()) {
        const parsedArea = parseDecimal(draft.areaM2);
        if (parsedArea == null || parsedArea < 5 || parsedArea > 500) {
          setFormError(t('review.error.areaRooms'));
          return;
        }
        areaM2 = Math.round(parsedArea * 10) / 10;
      }
      if (draft.rooms.trim()) {
        const parsedRooms = parseDecimal(draft.rooms);
        if (parsedRooms == null || !Number.isInteger(parsedRooms) || parsedRooms < 0 || parsedRooms > 20) {
          setFormError(t('review.error.areaRooms'));
          return;
        }
        rooms = parsedRooms;
      }
      if (draft.residents.trim()) {
        const parsedResidents = parseDecimal(draft.residents);
        if (
          parsedResidents == null ||
          !Number.isInteger(parsedResidents) ||
          parsedResidents < 1 ||
          parsedResidents > 20
        ) {
          setFormError(t('review.error.residents'));
          return;
        }
        residents = parsedResidents;
      }
    }
    setPublishing(true);
    try {
      const result = await submitRecord({
        category,
        subtype,
        cityId: draft.cityId,
        address: checkedAddress.value,
        lat: draft.lat,
        lng: draft.lng,
        amount: Math.round(amountRub * 100) / 100,
        quantity,
        areaM2,
        rooms,
        residents,
        date: draft.date,
        consent: true,
      });
      onRecordAdded(result.record, result.recordId);
      setPhase({ name: 'success', recordId: result.recordId, record: result.record });
    } catch (error) {
      const code = error instanceof ApiClientError ? error.code : 'GENERIC';
      setFormError(t(submitErrorKey(code)));
    } finally {
      setPublishing(false);
    }
  }

  const heading = (
    <div className="scanner-head">
      <div className="scanner-title">
        <span className="scanner-glyph" aria-hidden="true">
          <ScanLine size={20} />
        </span>
        <div>
          <span className="eyebrow">{t('scan.eyebrow')}</span>
          <h2>{t('scan.title')}</h2>
        </div>
      </div>
      <span className="status-pill">
        <span className="status-dot" />
        {t('scan.status')}
      </span>
    </div>
  );

  const ocrLanguageRow = (
    <div className="ocr-lang-row">
      <label className="ocr-lang-select">
        <span>{t('ocr.language')}</span>
        <select
          aria-label={t('ocr.language')}
          value={docLang}
          onChange={(event) => setDocLang(event.target.value)}
        >
          <option value="auto">
            {t('ocr.auto', { country: countryName(getCountry(countryId), locale) })}
          </option>
          {OCR_LANGUAGES.map((language) => (
            <option key={language.id} value={language.id}>
              {language.label}
            </option>
          ))}
        </select>
      </label>
      <span className="ocr-lang-hint">{t('ocr.hint')}</span>
    </div>
  );
  const draftCountryId = draft ? getCity(draft.cityId).countryId : countryId;
  const draftCurrency = draft ? getCountry(draftCountryId).currency : getCountry(countryId).currency;

  return (
    <section className="scanner-card" id="scanner" aria-label={t('scan.title')}>
      <input
        ref={inputRef}
        id={fileInputId}
        className="file-input"
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
        aria-label={t('scan.choose')}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void scanFile(file);
        }}
      />
      {heading}
      {(phase.name === 'idle' || phase.name === 'error') && ocrLanguageRow}

      {phase.name === 'idle' && (
        <>
          <div
            className={`dropzone${dragOver ? ' is-dragover' : ''}`}
            onDragOver={(event: DragEvent<HTMLDivElement>) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event: DragEvent<HTMLDivElement>) => {
              event.preventDefault();
              setDragOver(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void scanFile(file);
            }}
          >
            <div className="receipt-art" aria-hidden="true">
              <div className="receipt-paper">
                <div className="receipt-brand">COSTLENS · ПРИМЕР</div>
                <div className="receipt-line receipt-line--wide" />
                <div className="receipt-line" />
                <div className="receipt-line receipt-line--short" />
                <div className="receipt-stamp">− − −</div>
                <div className="receipt-line receipt-line--wide" />
                <div className="receipt-line" />
                <div className="receipt-total" />
                <span className="receipt-shield">
                  <ShieldCheck size={19} />
                </span>
              </div>
              <span className="receipt-scan-beam" />
            </div>
            <h3>{t('scan.dropTitle')}</h3>
            <span className="drop-or">{t('scan.dropOr')}</span>
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => inputRef.current?.click()}
            >
              <UploadCloud size={17} aria-hidden="true" />
              {t('scan.choose')}
            </button>
            <p className="formats">{t('scan.formats')}</p>
            <div className="drop-secondary">
              <button type="button" className="text-btn" onClick={() => void startExample()}>
                <FileText size={14} aria-hidden="true" />
                {t('scan.example')}
              </button>
              <span aria-hidden="true">·</span>
              <button type="button" className="text-btn" onClick={startManual}>
                {t('scan.manual')}
              </button>
            </div>
          </div>
          <p className="privacy-line">
            <LockKeyhole size={15} aria-hidden="true" />
            <span>{t('scan.privacy')}</span>
          </p>
        </>
      )}

      {phase.name === 'working' && (
        <div className="scanner-state scanner-working" aria-live="polite">
          <div className="working-glyph">
            <ScanLine size={30} aria-hidden="true" />
          </div>
          <h3>{t('scan.workingTitle')}</h3>
          <p>{t('scan.workingHint')}</p>
          <div
            className="progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overallProgress(phase.progress)}
            aria-label={t('scan.workingTitle')}
          >
            <span style={{ width: `${overallProgress(phase.progress)}%` }} />
          </div>
          <div className="working-meta">
            <span>
              {phase.progress.stage === 'model'
                ? t('scan.loadingModel', { p: phase.progress.progress ?? 0 })
                : phase.progress.stage === 'recognize'
                  ? t('scan.recognizing', { p: phase.progress.progress ?? 0 })
                  : phase.progress.stage === 'parsing'
                    ? t('scan.parsing')
                    : t('scan.preparing')}
            </span>
            {phase.progress.pages && phase.progress.pages > 1 && (
              <span>
                {t('scan.page', {
                  page: phase.progress.page ?? 1,
                  pages: phase.progress.pages,
                })}
              </span>
            )}
          </div>
          <button type="button" className="btn btn-quiet btn-small" onClick={cancelWorking}>
            {t('action.cancel')}
          </button>
        </div>
      )}

      {phase.name === 'error' && (
        <div className="scanner-state scanner-error" role="alert">
          <span className="error-glyph">
            <AlertTriangle size={25} aria-hidden="true" />
          </span>
          <h3>{t('action.retry')}</h3>
          <p>{t(SCAN_ERROR_KEYS[phase.code] ?? 'review.error.generic')}</p>
          <div className="button-row button-row--center">
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => inputRef.current?.click()}
            >
              {t('scan.choose')}
            </button>
            <button type="button" className="btn btn-outline" onClick={startManual}>
              {t('scan.manual')}
            </button>
          </div>
        </div>
      )}

      {phase.name === 'success' && (
        <div className="scanner-state scanner-success" role="status">
          <span className="success-glyph">
            <CheckCircle2 size={30} aria-hidden="true" />
          </span>
          <h3>{t('done.title')}</h3>
          <p>
            {phase.record?.restricted
              ? t('done.utilitiesPending', { n: phase.record.needed })
              : t('done.published', { n: phase.record?.confirmations ?? 1 })}
          </p>
          <div className="button-row button-row--center">
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => onViewOnMap(phase.record, phase.recordId)}
            >
              {t('done.view')}
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setPhase({ name: 'idle' });
                setDraft(null);
                setFormError('');
                window.setTimeout(() => inputRef.current?.click(), 30);
              }}
            >
              {t('done.again')}
            </button>
          </div>
        </div>
      )}

      {phase.name === 'review' && draft && (
        <div className="review-wrapper">
          <div className="review-intro">
            <span className="eyebrow">{t('review.eyebrow')}</span>
            <h3>{t('review.title')}</h3>
            <p>{t('review.subtitle')}</p>
            <p className="review-edit-hint">{t('review.editHint')}</p>
          </div>

          {draft.fromOcr && (
            <div className="review-context">
              <span className="context-chip">
                {draft.subtype
                  ? t('review.detected', { type: t(`sub.${draft.subtype}`) })
                  : t('review.detectedUnknown')}
              </span>
              {Object.keys(draft.piiCounts).length > 0 ? (
                <span className="context-chip context-chip--safe">
                  <ShieldCheck size={13} aria-hidden="true" />
                  {t('review.piiFound', { items: redactionSummary(draft.piiCounts, t) })}
                </span>
              ) : (
                <span className="context-chip context-chip--safe">{t('review.piiNone')}</span>
              )}
              <p className="review-disposed">
                <LockKeyhole size={13} aria-hidden="true" />
                {t('review.privacyDone')}
              </p>
              {draft.notes.length > 0 && (
                <ul className="review-notes">
                  {draft.notes
                    .filter((note) => NOTE_KEYS[note])
                    .map((note) => (
                      <li key={note}>{t(NOTE_KEYS[note])}</li>
                    ))}
                </ul>
              )}
            </div>
          )}

          <form className="review-form" onSubmit={handlePublish} noValidate>
            <div className="field-grid field-grid--two">
              <label className="field">
                <span>{t('review.category')}</span>
                <select
                  value={draft.category}
                  onChange={(event) => onCategoryChange(event.target.value)}
                  aria-label={t('review.category')}
                >
                  <option value="">{t('review.categoryPlaceholder')}</option>
                  {RECEIPT_CATEGORIES.map((category: ReceiptCategory) => (
                    <option key={category} value={category}>
                      {t(`cat.${category}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('review.subtype')}</span>
                <select
                  value={draft.subtype}
                  onChange={(event) => onSubtypeChange(event.target.value)}
                  disabled={!draft.category}
                  aria-label={t('review.subtype')}
                >
                  <option value="">{t('review.subtypePlaceholder')}</option>
                  {subtypesForCategory(draft.category).map((subtype) => (
                    <option key={subtype} value={subtype}>
                      {t(`sub.${subtype}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="field">
              <span>{t('review.address')}</span>
              <div className="input-with-button">
                <input
                  type="text"
                  value={draft.address}
                  onChange={(event) => onAddressChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      void handleFindAddress();
                    }
                  }}
                  placeholder={t('review.addressPlaceholder')}
                  autoComplete="street-address"
                  spellCheck={false}
                  maxLength={140}
                  aria-label={t('review.address')}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  onClick={() => void handleFindAddress()}
                  disabled={draft.suggestionState === 'loading'}
                >
                  {draft.suggestionState === 'loading' ? t('review.finding') : t('review.find')}
                </button>
              </div>
              <small>{t('review.addressHelp')}</small>
            </label>

            {draft.suggestionState === 'done' && draft.suggestions.length > 0 && (
              <div className="address-suggestions" role="listbox" aria-label={t('review.suggestions')}>
                {draft.suggestions.map((suggestion, index) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    key={`${suggestion.lat}-${suggestion.lng}-${index}`}
                    className="address-suggestion"
                    onClick={() => selectSuggestion(suggestion.label, suggestion.lat, suggestion.lng)}
                    title={suggestion.fullLabel}
                  >
                    <MapPin size={14} aria-hidden="true" />
                    <span>
                      <strong>{suggestion.label}</strong>
                      <small>{suggestion.fullLabel}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {draft.suggestionState === 'empty' && (
              <p className="field-note field-note--warn">{t('review.geocodeEmpty')}</p>
            )}
            {draft.suggestionState === 'unavailable' && (
              <p className="field-note field-note--warn">{t('review.geocodeUnavailable')}</p>
            )}

            <div className="field-grid field-grid--two">
              <label className="field">
                <span>{t('location.country')}</span>
                <select
                  value={draftCountryId}
                  onChange={(event) => onDraftCountryChange(event.target.value)}
                  aria-label={t('location.country')}
                >
                  {COUNTRIES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {flagEmoji(item.code)} {countryName(item, locale)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>{t('review.city')}</span>
                <select
                  value={draft.cityId}
                  onChange={(event) => onDraftCityChange(event.target.value)}
                  aria-label={t('review.city')}
                >
                  {citiesForCountry(draftCountryId).map((city) => (
                    <option key={city.id} value={city.id}>
                      {t(`city.${city.id}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="field-grid field-grid--two">
              <label className="field">
                <span>{t('review.date')}</span>
                <input
                  type="date"
                  value={draft.date}
                  max={todayMoscow()}
                  onChange={(event) => updateDraft({ date: event.target.value })}
                  aria-label={t('review.date')}
                />
                {draft.fromOcr && (
                  <small className={draft.dateRecognized ? '' : 'warn-text'}>
                    {draft.dateRecognized ? t('review.dateFromReceipt') : t('review.dateNotRecognized')}
                  </small>
                )}
              </label>
              <label className="field">
                <span>
                  {t('review.amount')} <small>· {draftCurrency}</small>
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(event) => updateDraft({ amount: event.target.value })}
                  placeholder="0,00"
                  maxLength={15}
                  autoComplete="off"
                  aria-label={t('review.amount')}
                />
              </label>
            </div>

            <label className="field">
              <span>
                {t('review.quantity')}
                {draft.subtype && (
                  <small> · {t(`review.unitHint.${SUBTYPES[draft.subtype].unit as Unit}`)}</small>
                )}
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={draft.quantity}
                onChange={(event) => updateDraft({ quantity: event.target.value })}
                placeholder="0"
                maxLength={12}
                autoComplete="off"
                aria-label={t('review.quantity')}
              />
            </label>

            {draft.category === 'utilities' && (
              <div className="field-grid field-grid--two">
                <label className="field">
                  <span>{t('review.areaM2')}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.areaM2}
                    onChange={(event) => updateDraft({ areaM2: event.target.value })}
                    placeholder={t('review.areaPlaceholder')}
                    maxLength={6}
                    autoComplete="off"
                    aria-label={t('review.areaM2')}
                  />
                </label>
                <label className="field">
                  <span>{t('review.rooms')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={draft.rooms}
                    onChange={(event) => updateDraft({ rooms: event.target.value })}
                    placeholder={t('review.roomsPlaceholder')}
                    maxLength={3}
                    autoComplete="off"
                    aria-label={t('review.rooms')}
                  />
                  <small>{t('review.roomsHint')}</small>
                </label>
                <label className="field">
                  <span>{t('review.residents')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={draft.residents}
                    onChange={(event) => updateDraft({ residents: event.target.value })}
                    placeholder={t('review.residentsPlaceholder')}
                    maxLength={3}
                    autoComplete="off"
                    aria-label={t('review.residents')}
                  />
                </label>
              </div>
            )}

            {(() => {
              const amountLocal = parseDecimal(draft.amount);
              const amount = amountLocal != null ? toRub(amountLocal, draftCurrency, rates) : null;
              const quantity = parseDecimal(draft.quantity);
              const preview =
                draft.subtype && amount != null && Number.isFinite(amount) && quantity != null && quantity > 0
                  ? formatUnitPrice(amount / quantity, SUBTYPES[draft.subtype].unit)
                  : null;
              return (
                <div className="calc-row">
                  <span>{t('review.normalized')}</span>
                  <strong>{preview ?? t('review.normalizedEmpty')}</strong>
                </div>
              );
            })()}

            <div className="location-row">
              <span className="location-icon" aria-hidden="true">
                <MapPin size={16} />
              </span>
              <span
                className={`location-status${draft.lat != null ? ' is-set' : ''}`}
                role="status"
              >
                {draft.lat != null && draft.lng != null
                  ? t('review.locationSet', {
                      lat: draft.lat.toFixed(5),
                      lng: draft.lng.toFixed(5),
                    })
                  : t('review.locationUnset')}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => setPickerOpen(true)}
              >
                {t('review.pickMap')}
              </button>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.consent}
                onChange={(event) => updateDraft({ consent: event.target.checked })}
              />
              <span className="checkbox-box" aria-hidden="true">
                <CheckCircle2 size={13} />
              </span>
              <span>{t('review.consent')}</span>
            </label>

            {!API_BASE && (
              <p className="form-notice" role="note">
                {t('review.offlineNote')}
              </p>
            )}
            {formError && (
              <p className="form-error" role="alert">
                <AlertTriangle size={14} aria-hidden="true" />
                <span>{formError}</span>
              </p>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => {
                  setPhase({ name: 'idle' });
                  setDraft(null);
                  setFormError('');
                }}
                disabled={publishing}
              >
                <X size={15} aria-hidden="true" />
                {t('review.cancel')}
              </button>
              <button type="submit" className="btn btn-gold" disabled={publishing || !API_BASE}>
                {publishing ? t('review.submitting') : t('review.submit')}
              </button>
            </div>
          </form>

          <LocationPicker
            open={pickerOpen}
            cityId={draft.cityId}
            initial={draft.lat != null && draft.lng != null ? { lat: draft.lat, lng: draft.lng } : null}
            onPick={(point, pickedCityId) => {
              const pickedCity = getCity(pickedCityId);
              setDraft((prev) =>
                (() => {
                  if (!prev) return prev;
                  const previousCountry = getCountry(getCity(prev.cityId).countryId);
                  let nextAmount = prev.amount;
                  const amount = parseDecimal(prev.amount);
                  if (previousCountry.id !== pickedCity.countryId && amount != null) {
                    const converted = convertCurrencyAmount(
                      amount,
                      previousCountry.currency,
                      getCountry(pickedCity.countryId).currency,
                      rates,
                    );
                    if (Number.isFinite(converted)) nextAmount = String(Math.round(converted * 100) / 100);
                  }
                  return {
                    ...prev,
                    cityId: pickedCity.id,
                    amount: nextAmount,
                    lat: point.lat,
                    lng: point.lng,
                    ...(prev.cityId !== pickedCity.id
                      ? { address: '', suggestions: [], suggestionState: 'idle' as const }
                      : {}),
                  };
                })(),
              );
              setPickerOpen(false);
              setFormError('');
            }}
            onClose={() => setPickerOpen(false)}
          />
        </div>
      )}
    </section>
  );
}
