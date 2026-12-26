import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import ru from './locales/ru.json';
import en from './locales/en.json';
import de from './locales/de.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import zh from './locales/zh.json';
import type { Currency, Language, RatesPayload, Unit } from '../types';
import { LOCALES, getCountry, isCurrency, isLanguage } from '../lib/catalog';
import { resolveInitialLocation } from '../lib/location';
import { fallbackRatesForUi, fetchRates } from '../lib/api';
import { formatDate, formatMoney, formatUnitPrice } from '../lib/format';

export type MessageKey = keyof typeof ru;
type Messages = Record<MessageKey, string>;

const DICTS: Record<Language, Messages> = {
  ru: ru as Messages,
  en: en as Messages,
  de: de as Messages,
  es: es as Messages,
  fr: fr as Messages,
  zh: zh as Messages,
};

export const LANGUAGE_NAMES: Record<Language, string> = {
  ru: 'Русский',
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  zh: '中文',
};

const LANG_KEY = 'costlens_lang_v1';
const CURRENCY_KEY = 'costlens_currency_v1';
const CURRENCY_MANUAL_KEY = 'costlens_currency_manual_v1';

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

function initialLanguage(): Language {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('lang');
    if (fromQuery && isLanguage(fromQuery)) return fromQuery;
    const stored = window.localStorage.getItem(LANG_KEY);
    if (stored && isLanguage(stored)) return stored;
  } catch {
    // storage may be unavailable
  }
  return 'ru';
}

interface CurrencyState {
  currency: Currency;
  manual: boolean;
}

function initialCurrencyState(lang: Language): CurrencyState {
  const location = resolveInitialLocation(lang);
  const autoCurrency = getCountry(location.countryId).currency;
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('currency');
    if (fromQuery && isCurrency(fromQuery)) return { currency: fromQuery, manual: true };
    const manual = window.localStorage.getItem(CURRENCY_MANUAL_KEY) === '1';
    const stored = window.localStorage.getItem(CURRENCY_KEY);
    if (manual && stored && isCurrency(stored)) return { currency: stored, manual: true };
  } catch {
    // ignore
  }
  return { currency: autoCurrency, manual: false };
}

interface I18nValue {
  lang: Language;
  currency: Currency;
  currencyManual: boolean;
  locale: string;
  rates: RatesPayload;
  ratesLoading: boolean;
  setLang: (next: Language) => void;
  /** Ручной выбор валюты: запоминается и больше не меняется при смене страны. */
  setCurrency: (next: Currency) => void;
  /** Вернуть автоматическую валюту страны. */
  setCurrencyAuto: (next: Currency) => void;
  /** Вызывается при смене/определении страны; не трогает ручной выбор. */
  applyCountryCurrency: (next: Currency) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  formatMoney: (amountRub: number, digits?: number) => string;
  formatUnitPrice: (amountRub: number, unit: Unit) => string;
  formatDate: (date: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(initialLanguage);
  const [currencyState, setCurrencyState] = useState<CurrencyState>(() => initialCurrencyState(initialLanguage()));
  const [rates, setRates] = useState<RatesPayload>(() => fallbackRatesForUi());
  const [ratesLoading, setRatesLoading] = useState(true);
  const { currency, manual: currencyManual } = currencyState;

  useEffect(() => {
    let alive = true;
    fetchRates()
      .then((next) => {
        if (alive) setRates(next);
      })
      .finally(() => {
        if (alive) setRatesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      const template = DICTS[lang][key as MessageKey] ?? ru[key as MessageKey] ?? key;
      return interpolate(template, params);
    },
    [lang],
  );

  useEffect(() => {
    document.documentElement.lang = LOCALES[lang];
    document.title = t('meta.title');
    const description = document.querySelector('meta[name="description"]');
    if (description) description.setAttribute('content', t('meta.description'));
  }, [lang, t]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  function persistCurrency(next: Currency, manual: boolean) {
    try {
      window.localStorage.setItem(CURRENCY_KEY, next);
      window.localStorage.setItem(CURRENCY_MANUAL_KEY, manual ? '1' : '0');
    } catch {
      // ignore
    }
  }

  const setCurrency = useCallback((next: Currency) => {
    setCurrencyState({ currency: next, manual: true });
    persistCurrency(next, true);
  }, []);

  const setCurrencyAuto = useCallback((next: Currency) => {
    setCurrencyState({ currency: next, manual: false });
    persistCurrency(next, false);
  }, []);

  const applyCountryCurrency = useCallback(
    (next: Currency) => {
      if (currencyManual) return;
      setCurrencyState({ currency: next, manual: false });
      persistCurrency(next, false);
    },
    [currencyManual],
  );

  const locale = LOCALES[lang];
  const value = useMemo<I18nValue>(
    () => ({
      lang,
      currency,
      currencyManual,
      locale,
      rates,
      ratesLoading,
      setLang,
      setCurrency,
      setCurrencyAuto,
      applyCountryCurrency,
      t,
      formatMoney: (amountRub, digits) => formatMoney(amountRub, currency, rates, locale, digits),
      formatUnitPrice: (amountRub, unit) =>
        formatUnitPrice(amountRub, unit, currency, rates, locale, t),
      formatDate: (date) => formatDate(date, locale),
    }),
    [
      lang,
      currency,
      currencyManual,
      locale,
      rates,
      ratesLoading,
      setLang,
      setCurrency,
      setCurrencyAuto,
      applyCountryCurrency,
      t,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n must be used inside I18nProvider');
  return context;
}

export { DICTS };
