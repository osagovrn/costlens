import { Flag, MapPin, ShieldAlert, X } from 'lucide-react';
import { useI18n } from '../i18n';
import type { RecordItem } from '../types';
import { Modal } from './Modal';

interface RecordDialogProps {
  record: RecordItem;
  onClose: () => void;
  onReport: () => void;
}

export function RecordDialog({ record, onClose, onReport }: RecordDialogProps) {
  const { t, locale, formatMoney, formatUnitPrice, formatDate } = useI18n();
  const basisNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(record.quantity ?? 0);
  const stationParts =
    record.source?.scope === 'station' ? record.address.split(', г. ') : null;
  const stationName = stationParts && stationParts.length > 1 ? stationParts[0] : null;
  const streetAddress =
    stationParts && stationParts.length > 1 ? `г. ${stationParts[1]}` : record.address;

  return (
    <Modal onClose={onClose} labelledBy="record-title" className="modal--record">
      <div className="modal-head">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            {t('record.eyebrow')}
          </div>
          <h2 id="record-title">{stationName ?? t(`sub.${record.subtype}`)}</h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('action.close')} data-autofocus>
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <div className="record-badges">
        <span className={`badge badge--${record.category}`}>{t(`cat.${record.category}`)}</span>
        {stationName && <span className="badge badge--subtype">{t(`sub.${record.subtype}`)}</span>}
        {!record.source && <span className={`badge badge--kind badge--${record.kind}`}>{t(`record.kind.${record.kind}`)}</span>}
      </div>

      <p className="record-address">
        <MapPin size={17} aria-hidden="true" />
        <span>{streetAddress}</span>
        <span className="record-city">{t(`city.${record.cityId}`)}</span>
      </p>

      {record.restricted ? (
        <div className="record-restricted">
          <span className="record-restricted-icon">
            <ShieldAlert size={24} aria-hidden="true" />
          </span>
          <div>
            <h3>{t('record.restrictedTitle')}</h3>
            <p>{t('record.restrictedText', { n: record.threshold })}</p>
            <p className="fine">{t('record.basedOn', { n: record.confirmations })}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="record-price-block">
            <span>{stationName ? t('record.pricePerLitre') : t('record.price')}</span>
            <strong>{formatUnitPrice(record.price ?? 0, record.unit)}</strong>
            {record.range && record.range[0] !== record.range[1] && (
              <small>
                {t('record.range')}: {formatUnitPrice(record.range[0], record.unit)} — {formatUnitPrice(record.range[1], record.unit)}
              </small>
            )}
          </div>
          <dl className="record-meta">
            <div>
              <dt>{t('record.totalPaid')}</dt>
              <dd>{formatMoney(record.amount ?? 0)}</dd>
            </div>
            <div>
              <dt>{t('record.basis')}</dt>
              <dd>
                {basisNumber} {t(`unit.${record.unit}`)}
              </dd>
            </div>
            <div>
              <dt>
                {stationName
                  ? t('record.lastReceiptDate')
                  : record.source
                    ? t('record.source')
                    : t('record.basedOn', { n: record.confirmations })}
              </dt>
              <dd>{record.source ? formatDate(record.source.date ?? record.latestDate) : formatDate(record.latestDate)}</dd>
            </div>
          </dl>
        </>
      )}

      {record.source && (
        <p className="record-source">
          {t('record.source')}:{' '}
          {record.source.url ? (
            <a href={record.source.url} target="_blank" rel="noreferrer noopener">
              {record.source.name}
            </a>
          ) : (
            record.source.name
          )}
          {record.source.date && <> · {formatDate(record.source.date)}</>}
          {record.source.scope && <> · {t(`source.scope.${record.source.scope}`)}</>}
        </p>
      )}

      <div className="record-notes">
        {record.source && <p>{t('record.sourceNote')}</p>}
        {record.source && record.category === 'utilities' && (
          <p>{t('record.utilitiesAverageNote')}</p>
        )}
        {record.kind === 'listing' && <p>{t('record.listingNote')}</p>}
        {record.category === 'utilities' && <p>{t('record.utilitiesNote')}</p>}
        {record.category === 'products' && <p>{t('record.productsNote')}</p>}
      </div>

      <div className="modal-actions modal-actions--between">
        <button type="button" className="btn btn-quiet btn-report" onClick={onReport}>
          <Flag size={15} aria-hidden="true" />
          {t('record.report')}
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          {t('action.close')}
        </button>
      </div>
    </Modal>
  );
}
