import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { VISIBLE_CATEGORIES, isCategory } from '../lib/catalog';
import type { CategoryId, RecordItem } from '../types';

interface CompareSectionProps {
  records: RecordItem[];
  cityId: string;
  query: string;
  category: CategoryId | 'all';
  onShowRecord: (record: RecordItem) => void;
}

type SortMode = 'priceAsc' | 'priceDesc' | 'fresh';

export function CompareSection({ records, cityId, query, category, onShowRecord }: CompareSectionProps) {
  const { t, formatUnitPrice, formatDate, locale } = useI18n();
  const visibleIds = useMemo(() => VISIBLE_CATEGORIES.map((item) => item.id as CategoryId), []);
  const [selected, setSelected] = useState<CategoryId>(
    isCategory(category) && visibleIds.includes(category) ? category : 'fuel',
  );
  const [sort, setSort] = useState<SortMode>('priceAsc');

  useEffect(() => {
    if (isCategory(category) && visibleIds.includes(category)) setSelected(category);
  }, [category, visibleIds]);

  const rows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(locale);
    const matched = records.filter(
      (record) =>
        record.cityId === cityId &&
        record.category === selected &&
        (!q || record.address.toLocaleLowerCase(locale).includes(q)),
    );
    return matched.sort((a, b) => {
      if (sort === 'fresh') {
        const byDate = b.latestDate.localeCompare(a.latestDate);
        if (byDate) return byDate;
      } else {
        const aNull = a.price == null;
        const bNull = b.price == null;
        if (aNull !== bNull) return aNull ? 1 : -1;
        if (!aNull && !bNull) {
          const diff = sort === 'priceAsc' ? a.price! - b.price! : b.price! - a.price!;
          if (diff) return diff;
        }
      }
      return b.confirmations - a.confirmations || a.address.localeCompare(b.address, locale);
    });
  }, [records, selected, cityId, query, sort, locale]);

  return (
    <section className="section compare-section" id="compare">
      <div className="section-inner">
        <div className="section-heading section-heading--split">
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {t('compare.kicker')}
            </span>
            <h2>{t('compare.title')}</h2>
            <p>{t('compare.subtitle')}</p>
          </div>
          <div className="compare-controls">
            <label className="field field--compact">
              <span>{t('select.category')}</span>
              <div className="select-wrap">
                <select
                  value={selected}
                  onChange={(event) => setSelected(event.target.value as CategoryId)}
                  aria-label={t('select.category')}
                >
                  {VISIBLE_CATEGORIES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {t(`cat.${item.id}`)}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </div>
            </label>
            <label className="field field--compact">
              <span>{t('compare.sort')}</span>
              <div className="select-wrap">
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as SortMode)}
                  aria-label={t('select.sort')}
                >
                  <option value="priceAsc">{t('compare.priceAsc')}</option>
                  <option value="priceDesc">{t('compare.priceDesc')}</option>
                  <option value="fresh">{t('compare.fresh')}</option>
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </div>
            </label>
          </div>
        </div>

        <div className="compare-note">
          <span className="compare-note-dot" aria-hidden="true" />
          <p>{t(`compare.note.${selected}`)}</p>
          <span className="compare-count">{t('compare.count', { n: rows.length })}</span>
        </div>

        <div className="compare-table" role="group" aria-label={t('compare.title')}>
          <div className="compare-row compare-head" aria-hidden="true">
            <span>{t('compare.place')}</span>
            <span>{t('compare.price')}</span>
            <span>{t('compare.range')}</span>
            <span>{t('compare.based')}</span>
            <span>{t('compare.updated')}</span>
          </div>
          {rows.length === 0 && <div className="compare-empty">{t('compare.empty')}</div>}
          {rows.map((record) => {
            const badge = record.source
              ? t('record.kind.market')
              : record.demo
                ? t('compare.demo')
                : record.kind === 'listing'
                  ? t('compare.badgeListing')
                  : t('compare.badgeReceipts');
            const range =
              record.range && record.range[0] !== record.range[1] && record.price != null
                ? `${formatUnitPrice(record.range[0], record.unit)} — ${formatUnitPrice(record.range[1], record.unit)}`
                : '—';
            return (
              <button
                type="button"
                className={`compare-row compare-data${record.restricted ? ' is-restricted' : ''}`}
                key={record.id}
                onClick={() => onShowRecord(record)}
                aria-label={`${t(`sub.${record.subtype}`)}, ${record.address}`}
              >
                <span className="cmp-place">
                  <strong>{record.address}</strong>
                  <small>
                    {t(`sub.${record.subtype}`)}
                    <i className={`row-badge row-badge--${record.kind}`}>{badge}</i>
                  </small>
                </span>
                <span className="cmp-price">
                  <strong>
                    {record.restricted || record.price == null
                      ? t('compare.insufficient')
                      : formatUnitPrice(record.price, record.unit)}
                  </strong>
                  <span className="row-open">
                    {t('compare.showOnMap')}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </span>
                </span>
                <span className="cmp-range">
                  <small>{t('compare.range')}</small>
                  <span>{range}</span>
                </span>
                <span className="cmp-based">
                  <small>{t('compare.based')}</small>
                  <strong>{record.source ? '—' : record.confirmations}</strong>
                </span>
                <span className="cmp-date">
                  <small>{t('compare.updated')}</small>
                  <span>{formatDate(record.latestDate)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
