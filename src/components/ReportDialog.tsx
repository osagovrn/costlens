import { useEffect, useState, type FormEvent } from 'react';
import { Flag, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { reportRecord, ApiClientError } from '../lib/api';
import { containsPii } from '../lib/privacy';
import type { RecordItem } from '../types';
import { Modal } from './Modal';

interface ReportDialogProps {
  record: RecordItem;
  onClose: () => void;
  onResult: (hidden: boolean) => void;
}

const REASONS = ['wrong_price', 'wrong_address', 'personal_data', 'spam', 'other'] as const;

export function ReportDialog({ record, onClose, onResult }: ReportDialogProps) {
  const { t } = useI18n();
  const [reason, setReason] = useState<string>('wrong_price');
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<null | { hidden: boolean }>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (done) document.querySelector<HTMLElement>('.modal-panel')?.scrollTo({ top: 0 });
  }, [done]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending) return;
    setError('');
    if (comment && containsPii(comment)) {
      setError(t('report.pii'));
      return;
    }
    setSending(true);
    try {
      const result = await reportRecord(record.id, reason, comment);
      setDone({ hidden: result.hidden });
      onResult(result.hidden);
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : '';
      if (code === 'OFFLINE' || code === 'NETWORK_ERROR') setError(t('review.error.offline'));
      else if (code === 'RATE_LIMITED') setError(t('review.error.rate'));
      else if (code === 'PII_IN_COMMENT') setError(t('report.pii'));
      else setError(t('review.error.generic'));
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal onClose={onClose} labelledBy="report-title" className="modal--report">
      <div className="modal-head">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            {t('record.eyebrow')}
          </div>
          <h2 id="report-title">{t('report.title')}</h2>
          <p>{t('report.subtitle')}</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('action.close')} data-autofocus>
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <p className="report-context">
        <span>{t(`sub.${record.subtype}`)}</span>
        <span>{record.address}</span>
      </p>

      {done ? (
        <div className="report-success" role="status">
          <span className="success-icon">
            <Flag size={21} aria-hidden="true" />
          </span>
          <p>{done.hidden ? t('report.doneHidden') : t('report.done')}</p>
          <button type="button" className="btn btn-gold" onClick={onClose}>
            {t('action.close')}
          </button>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <label className="field">
            <span>{t('report.reason')}</span>
            <select value={reason} onChange={(event) => setReason(event.target.value)}>
              {REASONS.map((code) => (
                <option key={code} value={code}>
                  {t(`report.reason.${code}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('report.comment')}</span>
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder={t('report.placeholder')}
              rows={4}
              maxLength={500}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions modal-actions--between">
            <button type="button" className="btn btn-quiet" onClick={onClose}>
              {t('action.cancel')}
            </button>
            <button type="submit" className="btn btn-gold" disabled={sending}>
              {sending ? t('report.sending') : t('report.submit')}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
