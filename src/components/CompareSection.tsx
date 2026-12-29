import { useMemo } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { buildHouseAnalysis, UTILITY_LINE_SUBTYPES, utilityHouses } from '../lib/houseAnalysis';
import type { RecordItem } from '../types';

interface CompareSectionProps {
  records: RecordItem[];
  cityId: string;
  selectedHouseKey?: string | null;
  onSelectHouse: (key: string) => void;
  onShowRecord: (record: RecordItem) => void;
}

/**
 * Раздел «Анализ квитанций ЖКХ»: выбранный на карте дом показывает
 * площадь, комнаты, адрес без квартиры и разбивку по услугам.
 * Городские ориентиры Numbeo не выдаём за квитанции дома.
 */
export function CompareSection({
  records,
  cityId,
  selectedHouseKey,
  onSelectHouse,
  onShowRecord,
}: CompareSectionProps) {
  const { t, formatMoney, formatUnitPrice, formatDate, locale } = useI18n();
  const houses = useMemo(() => utilityHouses(records, cityId), [records, cityId]);
  const analysis = useMemo(
    () => buildHouseAnalysis(records, cityId, selectedHouseKey),
    [records, cityId, selectedHouseKey],
  );
  const areaNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const quantityNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const restrictedLabel = (record: RecordItem) =>
    record.restricted || record.amount == null
      ? t('analysis.needMore', { n: record.needed || 1 })
      : formatMoney(record.amount);
  const missingServices = analysis
    ? UTILITY_LINE_SUBTYPES.filter(
        (subtype) => !analysis.lines.some((line) => line.subtype === subtype),
      )
    : [];

  return (
    <section className="section analysis-section" id="compare">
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
          {houses.length > 0 && (
            <label className="field field--compact analysis-house-picker">
              <span>{t('analysis.houseSelect')}</span>
              <div className="select-wrap">
                <select
                  value={analysis?.key ?? ''}
                  onChange={(event) => onSelectHouse(event.target.value)}
                  aria-label={t('analysis.houseSelect')}
                >
                  {houses.map((house) => (
                    <option key={house.key} value={house.key}>
                      {house.address}
                    </option>
                  ))}
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </div>
            </label>
          )}
        </div>

        {!analysis ? (
          <div className="analysis-card analysis-empty">{t('analysis.noHouses')}</div>
        ) : (
          <article className="analysis-card">
            <header className="analysis-head">
              <div>
                <span className="analysis-kicker">{t('analysis.selectedHouse')}</span>
                <h3>{analysis.address}</h3>
                <p>{t('analysis.privacyNote')}</p>
              </div>
              <div className="analysis-stats">
                <span>
                  <strong>{analysis.receipts}</strong>
                  {t('analysis.receipts')}
                </span>
                <span>
                  <strong>{analysis.authors}</strong>
                  {t('analysis.authors')}
                </span>
              </div>
            </header>

            {analysis.receiptRecords.length === 0 ? (
              <div className="analysis-empty analysis-empty--source">
                <p>{t('analysis.sourceOnly')}</p>
                {analysis.sourceRecord && (
                  <p className="analysis-source-line">
                    {analysis.sourceRecord.amount != null && formatMoney(analysis.sourceRecord.amount)}
                    {analysis.sourceRecord.price != null &&
                      ` · ${formatUnitPrice(analysis.sourceRecord.price, analysis.sourceRecord.unit)}`}
                    {` · ${formatDate(analysis.sourceRecord.latestDate)}`}
                  </p>
                )}
              </div>
            ) : (
              <>
                <dl className="analysis-facts">
                  <div>
                    <dt>{t('analysis.area')}</dt>
                    <dd>
                      {analysis.areaM2 != null
                        ? `${areaNumber.format(analysis.areaM2)} ${t('unit.m2')}`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('analysis.rooms')}</dt>
                    <dd>
                      {analysis.rooms == null
                        ? '—'
                        : analysis.rooms === 0
                          ? t('analysis.studio')
                      : analysis.rooms}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('analysis.residents')}</dt>
                    <dd>{analysis.residents != null ? analysis.residents : '—'}</dd>
                  </div>
                  <div className="analysis-fact-wide">
                    <dt>{t('analysis.address')}</dt>
                    <dd>{analysis.address}</dd>
                  </div>
                  <div>
                    <dt>{t('analysis.latest')}</dt>
                    <dd>{analysis.latestDate ? formatDate(analysis.latestDate) : '—'}</dd>
                  </div>
                </dl>
                {analysis.authors < 3 && (
                  <p className="analysis-note analysis-meta-hint">{t('analysis.metaHidden')}</p>
                )}

                {analysis.total && analysis.totalReceiptSum != null && (
                  <div className="analysis-sum">
                    <span>
                      {t('analysis.totalSum')}
                      {analysis.total.receiptCount != null && (
                        <small>
                          {' '}
                          · {t('analysis.receiptCountShort', { n: analysis.total.receiptCount })}
                        </small>
                      )}
                    </span>
                    <strong>{formatMoney(analysis.totalReceiptSum)}</strong>
                  </div>
                )}
                {analysis.total && analysis.totalReceiptSum != null && (
                  <p className="analysis-note">{t('analysis.totalSumNote')}</p>
                )}

                <div className="analysis-charges">
                  <h3>{t('analysis.charges')}</h3>
                  {analysis.lines.length === 0 && (
                    <p className="analysis-muted">{t('analysis.noCharges')}</p>
                  )}
                  {analysis.lines.map(({ subtype, record }) => {
                    const hasDetail =
                      !record.restricted &&
                      record.quantity != null &&
                      record.price != null &&
                      record.amount != null;
                    return (
                      <div className="analysis-line" key={subtype}>
                        <div className="analysis-line-text">
                          <span>{t(`sub.${subtype}`)}</span>
                          {hasDetail && (
                            <small className="analysis-line-detail">
                              {quantityNumber.format(record.quantity ?? 0)}{' '}
                              {t(`unit.${record.unit}`)} ×{' '}
                              {formatUnitPrice(record.price ?? 0, record.unit)}
                            </small>
                          )}
                        </div>
                        <span
                          className={`analysis-line-value${record.restricted ? ' is-restricted' : ''}`}
                        >
                          {restrictedLabel(record)}
                        </span>
                      </div>
                    );
                  })}
                  <div className="analysis-total">
                    <span>{t('analysis.total')}</span>
                    <strong>
                      {analysis.total ? restrictedLabel(analysis.total) : '—'}
                    </strong>
                    {analysis.total && !analysis.total.restricted && analysis.total.price != null && (
                      <small>{formatUnitPrice(analysis.total.price, analysis.total.unit)}</small>
                    )}
                  </div>
                </div>

                {missingServices.length > 0 && (
                  <div className="analysis-missing">
                    <strong>{t('analysis.missingTitle')}</strong>
                    <p>
                      {t('analysis.addPrompt')}{' '}
                      {missingServices.map((subtype) => t(`sub.${subtype}`)).join(' · ')}
                    </p>
                  </div>
                )}

                {!analysis.total && <p className="analysis-note">{t('analysis.noTotal')}</p>}
                <div className="analysis-notes">
                  <p>{t('analysis.note')}</p>
                  <p>{t('analysis.incomplete')}</p>
                  <p>{t('analysis.cohabitants')}</p>
                </div>
                <details className="analysis-guide">
                  <summary>{t('analysis.guideTitle')}</summary>
                  <ol>
                    <li>{t('analysis.guide1')}</li>
                    <li>{t('analysis.guide2')}</li>
                    <li>{t('analysis.guide3')}</li>
                    <li>{t('analysis.guide4')}</li>
                  </ol>
                </details>
                {analysis.total && (
                  <button
                    type="button"
                    className="btn btn-outline btn-small analysis-open"
                    onClick={() => onShowRecord(analysis.total!)}
                  >
                    {t('analysis.openRecord')}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </article>
        )}
      </div>
    </section>
  );
}
