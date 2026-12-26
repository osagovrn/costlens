import type { Currency, RatesPayload, Unit } from '../types';

export function convertFromRub(
  amountRub: number,
  currency: Currency,
  rates: Pick<RatesPayload, 'rates'>,
): number {
  const rate = rates.rates[currency];
  if (!Number.isFinite(rate) || rate <= 0) return amountRub;
  return amountRub / rate;
}

function decimalsForRub(amountRub: number): number {
  return Math.abs(amountRub) < 1000 ? 2 : 0;
}

export function formatMoney(
  amountRub: number,
  currency: Currency,
  rates: Pick<RatesPayload, 'rates'>,
  locale: string,
  digits?: number,
): string {
  const value = convertFromRub(amountRub, currency, rates);
  const fractionDigits = digits ?? decimalsForRub(amountRub);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);
  } catch {
    return `${value.toFixed(fractionDigits)} ${currency}`;
  }
}

export function unitLabel(unit: Unit, t: (key: string, params?: Record<string, string | number>) => string): string {
  if (unit === 'm2') return `${t('unit.m2')}·${t('unit.month')}`;
  return t(`unit.${unit}`);
}

export function formatUnitPrice(
  amountRub: number,
  unit: Unit,
  currency: Currency,
  rates: Pick<RatesPayload, 'rates'>,
  locale: string,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  return `${formatMoney(amountRub, currency, rates, locale)}/${unitLabel(unit, t)}`;
}

export function formatDate(isoDate: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${isoDate}T12:00:00Z`));
  } catch {
    return isoDate;
  }
}

export function todayMoscow(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function parseDecimal(value: string): number | null {
  const clean = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!clean || !/^-?\d+(?:\.\d+)?$/.test(clean)) return null;
  const number = Number(clean);
  return Number.isFinite(number) ? number : null;
}

export function maskRate(rate: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 }).format(rate);
}
