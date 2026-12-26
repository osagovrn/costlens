import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, Search, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { API_BASE, ApiClientError, geocodeAddress, submitRecord } from '../lib/api';
import {
  COUNTRIES,
  SUBTYPES,
  citiesForCountry,
  countryName,
  flagEmoji,
  getCity,
  getCountry,
  subtypesForCategory,
} from '../lib/catalog';
import { convertCurrencyAmount, parseDecimal, toRub, todayMoscow } from '../lib/format';
import { validateAddressClient } from '../lib/privacy';
import type { GeocodeSuggestion, RecordItem, SubtypeId } from '../types';
import { LocationPicker } from './LocationPicker';
import { Modal } from './Modal';

interface RentDialogProps {
  open: boolean;
  countryId: string;
  cityId: string;
  onClose: () => void;
  onRecordAdded: (record: RecordItem | null, recordId: string | null) => void;
  onViewOnMap: (record: RecordItem | null, recordId: string | null) => void;
}

function rentErrorKey(code: string): string {
  if (code === 'DUPLICATE') return 'review.error.duplicate';
  if (code === 'OFFLINE' || code === 'NETWORK_ERROR') return 'review.error.offline';
  if (code === 'RATE_LIMITED') return 'review.error.rate';
  if (code === 'PII_IN_ADDRESS' || code === 'PII_FIELD') return 'review.error.pii';
  if (code === 'OUT_OF_RANGE' || code === 'INVALID_AMOUNT') return 'review.error.range';
  if (code === 'OUTSIDE_CITY' || code === 'INVALID_COORDS' || code === 'INVALID_CITY') return 'review.error.location';
  return 'rent.error';
}

function RentInner({ cityId, onClose, onRecordAdded, onViewOnMap }: Omit<RentDialogProps, 'open'>) {
  const { t, locale, rates } = useI18n();
  const [subtype, setSubtype] = useState<SubtypeId>('rent_1');
  const [city, setCity] = useState(cityId);
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [consent, setConsent] = useState(false);
  const [suggestions, setSuggestions] = useState<GeocodeSuggestion[]>([]);
  const [suggestState, setSuggestState] = useState<'idle' | 'loading' | 'done' | 'empty' | 'unavailable'>('idle');
  const [formError, setFormError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [done, setDone] = useState<{ record: RecordItem | null; recordId: string } | null>(null);
  const selectedCountryId = getCity(city).countryId;
  const selectedCurrency = getCountry(selectedCountryId).currency;

  useEffect(() => {
    if (done) document.querySelector<HTMLElement>('.modal-panel')?.scrollTo({ top: 0 });
  }, [done]);

  function clearLocation() {
    setLat(null);
    setLng(null);
    setSuggestions([]);
    setSuggestState('idle');
  }

  async function findAddress() {
    const checked = validateAddressClient(address);
    if (!checked.ok) {
      setFormError(t(checked.reason === 'pii' ? 'rent.pii' : 'rent.error'));
      return;
    }
    setFormError('');
    setAddress(checked.value);
    setSuggestState('loading');
    setSuggestions([]);
    try {
      const list = await geocodeAddress(checked.value, city);
      setSuggestions(list);
      setSuggestState(list.length ? 'done' : 'empty');
    } catch {
      setSuggestState('unavailable');
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (publishing) return;
    setFormError('');
    if (!API_BASE) {
      setFormError(t('review.error.offline'));
      return;
    }
    const checked = validateAddressClient(address);
    if (!checked.ok) {
      setFormError(t(checked.reason === 'pii' ? 'rent.pii' : 'rent.error'));
      return;
    }
    if (lat == null || lng == null || !subtype || !SUBTYPES[subtype]) {
      setFormError(t('rent.error'));
      return;
    }
    const price = parseDecimal(amount);
    const priceRub = price != null ? toRub(price, selectedCurrency, rates) : Number.NaN;
    const [min, max] = SUBTYPES[subtype].range;
    if (price == null || !Number.isFinite(priceRub) || priceRub < min || priceRub > max) {
      setFormError(t('rent.error'));
      return;
    }
    if (!consent) {
      setFormError(t('rent.error'));
      return;
    }
    setPublishing(true);
    try {
      const result = await submitRecord({
        category: 'rent',
        subtype,
        cityId: city,
        address: checked.value,
        lat,
        lng,
        amount: Math.round(priceRub * 100) / 100,
        quantity: 1,
        date: todayMoscow(),
        consent: true,
      });
      onRecordAdded(result.record, result.recordId);
      setDone({ record: result.record, recordId: result.recordId });
    } catch (error) {
      setFormError(t(rentErrorKey(error instanceof ApiClientError ? error.code : 'GENERIC')));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <Modal onClose={onClose} labelledBy="rent-title" className="modal--rent">
      <div className="modal-head">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            {t('rent.eyebrow')}
          </div>
          <h2 id="rent-title">{done ? t('rent.success') : t('rent.title')}</h2>
          <p>{done ? t('rent.doneText') : t('rent.subtitle')}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('action.close')} data-autofocus>
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      {done ? (
        <div className="scanner-state scanner-success" role="status">
          <span className="success-glyph">
            <CheckCircle2 size={30} aria-hidden="true" />
          </span>
          <div className="button-row button-row--center">
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => onViewOnMap(done.record, done.recordId)}
            >
              {t('done.view')}
            </button>
            <button type="button" className="btn btn-outline" onClick={onClose}>
              {t('action.close')}
            </button>
          </div>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit} noValidate>
          <div className="field-grid field-grid--two">
            <label className="field">
              <span>{t('rent.subtype')}</span>
              <select
                value={subtype}
                onChange={(event) => setSubtype(event.target.value as SubtypeId)}
                aria-label={t('rent.subtype')}
              >
                {subtypesForCategory('rent').map((id) => (
                  <option key={id} value={id}>
                    {t(`sub.${id}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t('location.country')}</span>
              <select
                value={selectedCountryId}
                onChange={(event) => {
                  const nextCountry = getCountry(event.target.value);
                  if (nextCountry.id !== selectedCountryId) {
                    const currentAmount = parseDecimal(amount);
                    if (currentAmount != null) {
                      const converted = convertCurrencyAmount(
                        currentAmount,
                        selectedCurrency,
                        nextCountry.currency,
                        rates,
                      );
                      if (Number.isFinite(converted)) setAmount(String(Math.round(converted * 100) / 100));
                    }
                  }
                  setCity(nextCountry.defaultCityId);
                  setAddress('');
                  clearLocation();
                }}
                aria-label={t('location.country')}
              >
                {COUNTRIES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {flagEmoji(item.code)} {countryName(item, locale)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="field-grid field-grid--two">
            <label className="field">
              <span>{t('review.city')}</span>
              <select
                value={city}
                onChange={(event) => {
                  setCity(event.target.value);
                  clearLocation();
                }}
                aria-label={t('review.city')}
              >
                {citiesForCountry(selectedCountryId).map((item) => (
                  <option key={item.id} value={item.id}>
                    {t(`city.${item.id}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>
                {t('rent.amount')} <small>· {selectedCurrency}</small>
              </span>
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0"
                autoComplete="off"
                aria-label={t('rent.amount')}
              />
            </label>
          </div>

          <label className="field">
            <span>{t('review.address')}</span>
            <div className="input-with-button">
              <input
                type="text"
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value);
                  clearLocation();
                  setFormError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void findAddress();
                  }
                }}
                placeholder={t('review.addressPlaceholder')}
                autoComplete="street-address"
                maxLength={140}
                spellCheck={false}
                aria-label={t('review.address')}
              />
              <button
                type="button"
                className="btn btn-outline btn-small"
                onClick={() => void findAddress()}
                disabled={suggestState === 'loading'}
              >
                <Search size={14} aria-hidden="true" />
                {suggestState === 'loading' ? t('review.finding') : t('review.find')}
              </button>
            </div>
            <small>{t('review.addressHelp')}</small>
          </label>

          {suggestState === 'done' && suggestions.length > 0 && (
            <div className="address-suggestions" role="listbox" aria-label={t('review.suggestions')}>
              {suggestions.map((suggestion, index) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  key={`${suggestion.lat}-${suggestion.lng}-${index}`}
                  className="address-suggestion"
                  title={suggestion.fullLabel}
                  onClick={() => {
                    setAddress(suggestion.label);
                    setLat(suggestion.lat);
                    setLng(suggestion.lng);
                    setSuggestions([]);
                    setSuggestState('idle');
                    setFormError('');
                  }}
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
          {suggestState === 'empty' && <p className="field-note field-note--warn">{t('review.geocodeEmpty')}</p>}
          {suggestState === 'unavailable' && (
            <p className="field-note field-note--warn">{t('review.geocodeUnavailable')}</p>
          )}

          <div className="location-row">
            <span className="location-icon" aria-hidden="true">
              <MapPin size={16} />
            </span>
            <span className={`location-status${lat != null ? ' is-set' : ''}`} role="status">
              {lat != null && lng != null
                ? t('review.locationSet', { lat: lat.toFixed(5), lng: lng.toFixed(5) })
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
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span className="checkbox-box" aria-hidden="true">
              <CheckCircle2 size={13} />
            </span>
            <span>{t('rent.consent')}</span>
          </label>

          {!API_BASE && <p className="form-notice">{t('review.offlineNote')}</p>}
          {formError && (
            <p className="form-error" role="alert">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>{formError}</span>
            </p>
          )}

          <div className="modal-actions modal-actions--between">
            <button type="button" className="btn btn-quiet" onClick={onClose} disabled={publishing}>
              {t('action.cancel')}
            </button>
            <button type="submit" className="btn btn-gold" disabled={publishing || !API_BASE}>
              {publishing ? t('review.submitting') : t('rent.submit')}
            </button>
          </div>
        </form>
      )}

      <LocationPicker
        open={pickerOpen}
        cityId={city}
        initial={lat != null && lng != null ? { lat, lng } : null}
        onPick={(point, pickedCityId) => {
          if (pickedCityId !== city) {
            setAddress('');
            const pickedCountry = getCountry(getCity(pickedCityId).countryId);
            if (pickedCountry.id !== selectedCountryId) {
              const currentAmount = parseDecimal(amount);
              if (currentAmount != null) {
                const converted = convertCurrencyAmount(
                  currentAmount,
                  selectedCurrency,
                  pickedCountry.currency,
                  rates,
                );
                if (Number.isFinite(converted)) setAmount(String(Math.round(converted * 100) / 100));
              }
            }
          }
          setCity(pickedCityId);
          setLat(point.lat);
          setLng(point.lng);
          setPickerOpen(false);
          setFormError('');
        }}
        onClose={() => setPickerOpen(false)}
      />
    </Modal>
  );
}

export function RentDialog(props: RentDialogProps) {
  if (!props.open) return null;
  return <RentInner {...props} />;
}
