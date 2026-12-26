import {
  ArrowRight,
  Check,
  Eye,
  FileText,
  LockKeyhole,
  MapPin,
  ReceiptText,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { DataMode } from '../types';
import { POLICY_URL, SOURCE_URL } from '../lib/links';
import { LogoMark } from './Logo';

export function HowSection({ onUpload }: { onUpload: () => void }) {
  const { t } = useI18n();
  const steps = [
    { n: '01', icon: UploadCloud, title: t('how.step1.title'), text: t('how.step1.text') },
    { n: '02', icon: ReceiptText, title: t('how.step2.title'), text: t('how.step2.text') },
    { n: '03', icon: MapPin, title: t('how.step3.title'), text: t('how.step3.text') },
  ];
  return (
    <section className="section how-section" id="how">
      <div className="section-inner">
        <div className="section-heading section-heading--split section-heading--how">
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {t('how.kicker')}
            </span>
            <h2>{t('how.title')}</h2>
          </div>
          <button type="button" className="btn btn-gold btn-large" onClick={onUpload}>
            <UploadCloud size={18} aria-hidden="true" />
            {t('how.cta')}
          </button>
        </div>
        <div className="steps-grid">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <article className="step-card" key={step.n}>
                <div className="step-topline">
                  <span className="step-number">{step.n}</span>
                  <span className="step-icon">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
                {index < steps.length - 1 && (
                  <span className="step-connector" aria-hidden="true">
                    <ArrowRight size={16} />
                  </span>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PrivacySection() {
  const { t } = useI18n();
  return (
    <section className="section privacy-section" id="privacy">
      <div className="section-inner">
        <div className="section-heading section-heading--center">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            {t('privacy.kicker')}
          </span>
          <h2>{t('privacy.title')}</h2>
        </div>

        <div className="privacy-grid">
          <article className="privacy-card privacy-card--stay">
            <div className="privacy-card-head">
              <span className="privacy-icon">
                <LockKeyhole size={22} aria-hidden="true" />
              </span>
              <h3>{t('privacy.staysTitle')}</h3>
            </div>
            <ul>
              {[1, 2, 3, 4, 5].map((n) => (
                <li key={n}>
                  <span className="list-mark list-mark--safe">
                    <Check size={13} aria-hidden="true" />
                  </span>
                  {t(`privacy.stays${n}`)}
                </li>
              ))}
            </ul>
          </article>
          <article className="privacy-card privacy-card--public">
            <div className="privacy-card-head">
              <span className="privacy-icon">
                <Eye size={22} aria-hidden="true" />
              </span>
              <h3>{t('privacy.goesTitle')}</h3>
            </div>
            <ul>
              {[1, 2, 3, 4, 5].map((n) => (
                <li key={n}>
                  <span className="list-mark">
                    <MapPin size={13} aria-hidden="true" />
                  </span>
                  {t(`privacy.goes${n}`)}
                </li>
              ))}
            </ul>
          </article>
        </div>

        <div className="privacy-foot">
          <p>{t('privacy.note')}</p>
          <p className="privacy-mapnote">
            <ShieldCheck size={15} aria-hidden="true" />
            {t('privacy.mapNote')}
          </p>
          <a className="text-link" href={POLICY_URL} target="_blank" rel="noreferrer noopener">
            <FileText size={15} aria-hidden="true" />
            {t('privacy.policy')}
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

export function TrustSection() {
  const { t } = useI18n();
  return (
    <section className="section trust-section" id="trust">
      <div className="section-inner">
        <div className="section-heading section-heading--split">
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {t('trust.kicker')}
            </span>
            <h2>{t('trust.title')}</h2>
          </div>
          <p className="section-intro">{t('trust.intro')}</p>
        </div>
        <div className="trust-grid">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <article className="trust-card" key={n}>
              <span className="trust-index">{String(n).padStart(2, '0')}</span>
              <h3>{t(`trust.card${n}.title`)}</h3>
              <p>{t(`trust.card${n}.text`)}</p>
            </article>
          ))}
        </div>
        <div className="trust-notes">
          <p>{t('trust.rateNote')}</p>
          <p>{t('trust.fine')}</p>
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  const { t } = useI18n();
  return (
    <section className="section faq-section" id="faq">
      <div className="section-inner faq-layout">
        <div className="section-heading faq-heading">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            {t('faq.kicker')}
          </span>
          <h2>{t('faq.title')}</h2>
          <p className="faq-deco" aria-hidden="true">
            ?
          </p>
        </div>
        <div className="faq-list">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <details className="faq-item" key={n}>
              <summary>
                <span>{t(`faq.q${n}`)}</span>
                <span className="faq-plus" aria-hidden="true" />
              </summary>
              <div className="faq-answer">
                <p>{t(`faq.a${n}`)}</p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Footer({ mode }: { mode: DataMode }) {
  const { t, formatDate, rates } = useI18n();
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <a className="brand brand--footer" href="#map" aria-label="CostLens">
            <LogoMark size={34} />
            <strong>CostLens</strong>
          </a>
          <p>{t('brand.tagline')}</p>
          <p className={`footer-mode${mode === 'live' ? ' is-live' : ''}`}>
            <span className="status-dot" />
            {mode === 'live' ? t('footer.apiOnline') : t('footer.demoOffline')}
          </p>
        </div>

        <div className="footer-col">
          <h3>{t('nav.map')}</h3>
          <a href="#map">{t('nav.map')}</a>
          <a href="#compare">{t('nav.compare')}</a>
          <a href="#scanner">{t('nav.scanner')}</a>
          <a href="#privacy">{t('nav.privacy')}</a>
          <a href="#faq">{t('nav.faq')}</a>
        </div>

        <div className="footer-col">
          <h3>{t('privacy.policy')}</h3>
          <a href={POLICY_URL} target="_blank" rel="noreferrer noopener">
            {t('footer.privacy')}
          </a>
          <a href={SOURCE_URL} target="_blank" rel="noreferrer noopener">
            {t('footer.source')}
          </a>
          <p className="footer-rate">
            {t('footer.rates', { source: rates.source, date: formatDate(rates.date) })}
            {rates.stale ? ` · ${t('footer.ratesStale')}` : ''}
          </p>
        </div>
      </div>
      <div className="footer-bottom">
        <p>{t('footer.disclaimer')}</p>
        <p>
          © {year} {t('footer.rights')}
        </p>
      </div>
    </footer>
  );
}
