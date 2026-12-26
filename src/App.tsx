import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, ShieldCheck, Users } from 'lucide-react';
import { useI18n } from './i18n';
import { fetchRecords } from './lib/api';
import type { CategoryId, DataMode, RecordItem } from './types';
import { Header } from './components/Header';
import { MapPanel } from './components/MapPanel';
import { Scanner } from './components/Scanner';
import { CompareSection } from './components/CompareSection';
import {
  FaqSection,
  Footer,
  HowSection,
  PrivacySection,
  TrustSection,
} from './components/StaticSections';
import { RecordDialog } from './components/RecordDialog';
import { ReportDialog } from './components/ReportDialog';
import { RentDialog } from './components/RentDialog';

export default function App() {
  const { t, locale } = useI18n();
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [dataMode, setDataMode] = useState<DataMode>('offline');
  const [loading, setLoading] = useState(true);
  const [cityId, setCityId] = useState('moscow');
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [reportRecord, setReportRecord] = useState<RecordItem | null>(null);
  const [rentOpen, setRentOpen] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  const loadRecords = useCallback(async (): Promise<RecordItem[]> => {
    const result = await fetchRecords();
    setRecords(result.records);
    setDataMode(result.mode);
    setLoading(false);
    return result.records;
  }, []);

  useEffect(() => {
    let alive = true;
    fetchRecords().then((result) => {
      if (!alive) return;
      setRecords(result.records);
      setDataMode(result.mode);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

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
  const hasDemo = mapRecords.some((record) => record.demo);

  const handleRecordAdded = useCallback(
    (record: RecordItem | null, recordId: string | null) => {
      if (record) {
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
    setRecords((prev) => (prev.some((item) => item.id === record.id) ? prev : [...prev, record]));
    setCityId(record.cityId);
    setCategory(record.category);
    setQuery('');
    setActiveRecordId(record.id);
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

  return (
    <div className="app">
      <div className="ambient ambient--one" aria-hidden="true" />
      <div className="ambient ambient--two" aria-hidden="true" />
      <Header onUpload={openUpload} onAddRent={() => setRentOpen(true)} />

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
              cityId={cityId}
              onCityChange={setCityId}
              category={category}
              onCategoryChange={setCategory}
              query={query}
              onQueryChange={setQuery}
              onResetFilters={() => {
                setCategory('all');
                setQuery('');
              }}
              onSelect={setActiveRecordId}
              onAddRent={() => setRentOpen(true)}
              loading={loading}
              hasDemo={hasDemo}
              activeId={activeRecordId}
            />
            <div className="side-stack">
              <Scanner
                inputRef={receiptInputRef}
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
          query={query}
          category={category}
          onShowRecord={revealRecord}
        />
        <PrivacySection />
        <TrustSection />
        <FaqSection />
      </main>

      <Footer mode={dataMode} />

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
