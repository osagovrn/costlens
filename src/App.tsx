import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, ShieldCheck, Users } from 'lucide-react';
import { useI18n } from './i18n';
import { API_BASE, fetchRecords, locateCoords } from './lib/api';
import { getCity, getCountry, isVisibleCategory } from './lib/catalog';
import { houseKey } from './lib/houseAnalysis';
import {
  locateNearestLocally,
  persistLocation,
  resolveInitialLocation,
  type ResolvedLocation,
} from './lib/location';
import type { CategoryId, DataMode, LocationStatus, RecordItem } from './types';
import { Header } from './components/Header';
import { DemoBanner } from './components/DemoBanner';
import { MapPanel } from './components/MapPanel';
import { Scanner } from './components/Scanner';
import { CompareSection } from './components/CompareSection';
import {
  FaqSection,
  Footer,
  HowSection,
  LegalSection,
  PrivacySection,
  TrustSection,
} from './components/StaticSections';
import { RecordDialog } from './components/RecordDialog';
import { ReportDialog } from './components/ReportDialog';
import { RentDialog } from './components/RentDialog';

export default function App() {
  const { t, lang, locale, applyCountryCurrency } = useI18n();
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [dataMode, setDataMode] = useState<DataMode>('offline');
  const [loading, setLoading] = useState(true);
  const initialLocationRef = useRef<ResolvedLocation | null>(null);
  if (!initialLocationRef.current) initialLocationRef.current = resolveInitialLocation(lang);
  const initialLocation = initialLocationRef.current;
  const [countryId, setCountryId] = useState(initialLocation.countryId);
  const [cityId, setCityId] = useState(initialLocation.cityId);
  const [locationManual, setLocationManual] = useState(initialLocation.manual);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const [locating, setLocating] = useState(false);
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [analysisHouseKey, setAnalysisHouseKey] = useState<string | null>(null);
  const [reportRecord, setReportRecord] = useState<RecordItem | null>(null);
  const [rentOpen, setRentOpen] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const detectRunRef = useRef(0);
  const autoTriedRef = useRef(false);

  const loadRecords = useCallback(async (): Promise<RecordItem[]> => {
    const result = await fetchRecords();
    const visible = result.records.filter((record) => isVisibleCategory(record.category));
    setRecords(visible);
    setDataMode(result.mode);
    setLoading(false);
    return visible;
  }, []);

  useEffect(() => {
    let alive = true;
    fetchRecords().then((result) => {
      if (!alive) return;
      setRecords(result.records.filter((record) => isVisibleCategory(record.category)));
      setDataMode(result.mode);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Автоматическая валюта страны. Ручной выбор валюты этот эффект не меняет.
  useEffect(() => {
    applyCountryCurrency(getCountry(countryId).currency);
  }, [countryId, applyCountryCurrency]);

  const detectLocation = useCallback(() => {
    const run = ++detectRunRef.current;
    if (!('geolocation' in navigator)) {
      setLocationStatus('unavailable');
      return;
    }
    setLocating(true);
    setLocationStatus('locating');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        let result: {
          supported: boolean;
          exact?: boolean;
          countryId?: string;
          cityId?: string;
        };
        let usedApi = false;
        if (API_BASE) {
          try {
            result = await locateCoords(lat, lng);
            usedApi = true;
          } catch {
            result = locateNearestLocally(lat, lng);
          }
        } else {
          result = locateNearestLocally(lat, lng);
        }
        if (run !== detectRunRef.current) return;
        setLocating(false);
        if (result.supported && result.countryId && result.cityId) {
          const city = getCity(result.cityId);
          const country = getCountry(city.countryId);
          setCountryId(country.id);
          setCityId(city.id);
          setLocationManual(false);
          setActiveRecordId(null);
          setQuery('');
          persistLocation(country.id, city.id, false);
          setLocationStatus(result.exact === false ? 'approx' : 'auto');
        } else {
          setLocationStatus(usedApi && result.supported === false ? 'unsupported' : 'unavailable');
        }
      },
      (error) => {
        if (run !== detectRunRef.current) return;
        setLocating(false);
        setLocationStatus(error.code === 1 ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  }, []);

  useEffect(() => {
    if (autoTriedRef.current) return;
    autoTriedRef.current = true;
    if (!initialLocation.manual) detectLocation();
  }, [detectLocation, initialLocation.manual]);

  function commitManualLocation(nextCountryId: string, nextCityId: string) {
    detectRunRef.current += 1;
    const city = getCity(nextCityId);
    const country = getCountry(nextCountryId);
    // Город обязан принадлежать выбранной стране.
    const safeCity = city.countryId === country.id ? city : getCity(country.defaultCityId);
    setLocating(false);
    setCountryId(country.id);
    setCityId(safeCity.id);
    setLocationManual(true);
    setLocationStatus('idle');
    setActiveRecordId(null);
    setQuery('');
    persistLocation(country.id, safeCity.id, true);
  }

  function handleCountryChange(nextCountryId: string) {
    const country = getCountry(nextCountryId);
    if (country.id === countryId) return;
    commitManualLocation(country.id, country.defaultCityId);
  }

  function handleCityChange(nextCityId: string) {
    const city = getCity(nextCityId);
    if (city.id === cityId) return;
    commitManualLocation(city.countryId, city.id);
  }

  const mapRecords = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale);
    return records.filter(
      (record) =>
        record.cityId === cityId &&
        (category === 'all' || record.category === category) &&
        (!q || record.address.toLocaleLowerCase(locale).includes(q)),
    );
  }, [records, cityId, category, query, locale]);

  const activeRecord = activeRecordId
    ? records.find((record) => record.id === activeRecordId) ?? null
    : null;

  const handleRecordAdded = useCallback(
    (record: RecordItem | null, recordId: string | null) => {
      if (record) {
        if (!isVisibleCategory(record.category)) return;
        setRecords((prev) => {
          const exists = prev.some((item) => item.id === record.id);
          return exists ? prev.map((item) => (item.id === record.id ? record : item)) : [...prev, record];
        });
        setDataMode('live');
      } else if (recordId) {
        void loadRecords();
      }
    },
    [loadRecords],
  );

  const revealRecord = useCallback((record: RecordItem) => {
    if (!isVisibleCategory(record.category)) return;
    setRecords((prev) => (prev.some((item) => item.id === record.id) ? prev : [...prev, record]));
    const city = getCity(record.cityId);
    setCountryId(city.countryId);
    setCityId(city.id);
    setLocationManual(true);
    persistLocation(city.countryId, city.id, true);
    setCategory(record.category);
    setQuery('');
    setActiveRecordId(record.id);
    if (record.category === 'utilities') setAnalysisHouseKey(houseKey(record));
    window.setTimeout(() => {
      document.getElementById('map')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  }, []);

  const revealPublished = useCallback(
    async (record: RecordItem | null, recordId: string | null) => {
      let target = record;
      if (!target && recordId) {
        target = records.find((item) => item.id === recordId) ?? null;
        if (!target) {
          const fresh = await loadRecords();
          target = fresh.find((item) => item.id === recordId) ?? null;
        }
      }
      if (target) {
        revealRecord(target);
      } else {
        document.getElementById('map')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [records, loadRecords, revealRecord],
  );

  function openUpload() {
    receiptInputRef.current?.click();
    document.getElementById('scanner')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const country = getCountry(countryId);

  return (
    <div className="app">
      <div className="ambient ambient--one" aria-hidden="true" />
      <div className="ambient ambient--two" aria-hidden="true" />
      <Header
        onUpload={openUpload}
        onAddRent={() => setRentOpen(true)}
        autoCurrency={country.currency}
      />
      <DemoBanner onUpload={openUpload} />

      <main>
        <section className="hero-section" id="map" aria-label={t('map.aria')}>
          <div className="hero-copy">
            <div className="hero-copy-main">
              <div className="eyebrow">
                <span className="eyebrow-dot" />
                {t('hero.kicker')}
              </div>
              <h1>
                <span>{t('hero.titleA')}</span>
                <em>{t('hero.titleB')}</em>
              </h1>
            </div>
            <div className="hero-copy-side">
              <p>{t('hero.subtitle')}</p>
              <div className="hero-chips">
                <span>{t('hero.chip1')}</span>
                <span>{t('hero.chip2')}</span>
                <span>{t('hero.chip3')}</span>
              </div>
            </div>
          </div>
          <div className="hero-grid">
            <MapPanel
              records={mapRecords}
              countryId={countryId}
              cityId={cityId}
              onCountryChange={handleCountryChange}
              onCityChange={handleCityChange}
              onDetectLocation={detectLocation}
              locating={locating}
              locationStatus={locationStatus}
              category={category}
              onCategoryChange={setCategory}
              query={query}
              onQueryChange={setQuery}
              onResetFilters={() => {
                setCategory('all');
                setQuery('');
              }}
              onSelect={(id) => {
                setActiveRecordId(id);
                const selected = records.find((record) => record.id === id);
                if (selected?.category === 'utilities') setAnalysisHouseKey(houseKey(selected));
              }}
              onAddRent={() => setRentOpen(true)}
              loading={loading}
              activeId={activeRecordId}
            />
            <div className="side-stack">
              <Scanner
                inputRef={receiptInputRef}
                countryId={countryId}
                cityId={cityId}
                onRecordAdded={handleRecordAdded}
                onViewOnMap={(record, recordId) => void revealPublished(record, recordId)}
                onStartRent={() => setRentOpen(true)}
              />
              <aside className="assurance-card" aria-label={t('hero.kicker')}>
                <div className="assurance-row">
                  <span className="assurance-icon">
                    <ShieldCheck size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{t('scan.localOnly')}</strong>
                    <span>{t('hero.chip1')}</span>
                  </div>
                </div>
                <div className="assurance-row">
                  <span className="assurance-icon">
                    <BadgeCheck size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{t('hero.chip2')}</strong>
                    <span>{t('brand.tagline')}</span>
                  </div>
                </div>
                <div className="assurance-row">
                  <span className="assurance-icon">
                    <Users size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{t('hero.chip3')}</strong>
                    <span>{t('privacy.stays5')}</span>
                  </div>
                </div>
              </aside>
            </div>
          </div>
        </section>

        <HowSection onUpload={openUpload} />
        <CompareSection
          records={records}
          cityId={cityId}
          selectedHouseKey={analysisHouseKey}
          onSelectHouse={setAnalysisHouseKey}
          onShowRecord={revealRecord}
        />
        <PrivacySection />
        <TrustSection />
        <FaqSection />
      </main>

      <Footer mode={dataMode} />
      <LegalSection />

      {activeRecord && (
        <RecordDialog
          record={activeRecord}
          onClose={() => setActiveRecordId(null)}
          onReport={() => {
            setActiveRecordId(null);
            setReportRecord(activeRecord);
          }}
        />
      )}
      {reportRecord && (
        <ReportDialog
          record={reportRecord}
          onClose={() => setReportRecord(null)}
          onResult={(hidden) => {
            if (hidden) {
              setRecords((prev) => prev.filter((record) => record.id !== reportRecord.id));
            }
          }}
        />
      )}
      <RentDialog
        open={rentOpen}
        countryId={countryId}
        cityId={cityId}
        onClose={() => setRentOpen(false)}
        onRecordAdded={handleRecordAdded}
        onViewOnMap={(record, recordId) => {
          setRentOpen(false);
          void revealPublished(record, recordId);
        }}
      />
    </div>
  );
}
