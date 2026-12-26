import { Upload } from 'lucide-react';
import { CURRENCIES, LANGUAGES, type Currency } from '../types';
import { LANGUAGE_NAMES, useI18n } from '../i18n';
import { LogoMark } from './Logo';

interface HeaderProps {
  onUpload: () => void;
  onAddRent: () => void;
  autoCurrency: Currency;
}

const NAV_ITEMS = [
  ['nav.map', '#map'],
  ['nav.scanner', '#scanner'],
  ['nav.compare', '#compare'],
  ['nav.privacy', '#privacy'],
  ['nav.faq', '#faq'],
] as const;

export function Header({ onUpload, onAddRent, autoCurrency }: HeaderProps) {
  const { t, lang, setLang, currency, currencyManual, setCurrency, setCurrencyAuto } = useI18n();

  return (
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="#map" aria-label={`CostLens — ${t('brand.tagline')}`}>
          <span className="brand-mark">
            <LogoMark size={36} />
          </span>
          <span className="brand-text">
            <strong>CostLens</strong>
            <small>{t('brand.tagline')}</small>
          </span>
        </a>

        <nav className="main-nav" aria-label={t('nav.aria')}>
          {NAV_ITEMS.map(([key, href], index) => (
            <a key={key} href={href} className={index === 0 ? 'is-current' : undefined}>
              {t(key)}
            </a>
          ))}
        </nav>

        <div className="header-controls">
          <label className="compact-select">
            <span className="sr-only">{t('select.currency')}</span>
            <select
              aria-label={t('select.currency')}
              value={currencyManual ? currency : 'AUTO'}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'AUTO') setCurrencyAuto(autoCurrency);
                else setCurrency(value as Currency);
              }}
            >
              <option value="AUTO">
                {t('currency.auto')} · {autoCurrency}
              </option>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <label className="compact-select compact-select--lang">
            <span className="sr-only">{t('select.language')}</span>
            <select
              aria-label={t('select.language')}
              value={lang}
              onChange={(event) => setLang(event.target.value as typeof lang)}
            >
              {LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_NAMES[code]}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-gold header-upload" type="button" onClick={onUpload}>
            <Upload size={16} aria-hidden="true" />
            <span>{t('action.upload')}</span>
          </button>
          <button className="btn btn-quiet header-rent" type="button" onClick={onAddRent}>
            <span>{t('action.addRent')}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
