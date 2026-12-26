import { describe, expect, it } from 'vitest';
import {
  convertCurrencyAmount,
  convertFromRub,
  formatMoney,
  parseDecimal,
  toRub,
  todayMoscow,
} from './format';

const rates = {
  RUB: 1,
  USD: 81.904,
  EUR: 87.5963,
  CNY: 12.2364,
  GBP: 104.3211,
  TRY: 1.59158,
  CAD: 57.1197,
  AUD: 53.3932,
  CHF: 94.6539,
  JPY: 0.505893,
  KRW: 0.061205,
  INR: 0.882291,
  IDR: 0.004442,
  BRL: 14.4259,
  AED: 22.302,
  SAR: 21.8411,
};

describe('валюты', () => {
  it('пересчитывает рубли в валюту по курсу ЦБ', () => {
    expect(convertFromRub(8190.4, 'USD', { rates })).toBeCloseTo(100, 8);
    expect(convertFromRub(8759.63, 'EUR', { rates })).toBeCloseTo(100, 8);
    expect(convertFromRub(1223.64, 'CNY', { rates })).toBeCloseTo(100, 8);
    expect(convertFromRub(500, 'RUB', { rates })).toBe(500);
  });

  it('переводит сумму чека из валюты страны в рубли и между валютами', () => {
    expect(toRub(1.75, 'EUR', { rates })).toBeCloseTo(153.2935, 4);
    expect(toRub(172, 'JPY', { rates })).toBeCloseTo(87.0136, 4);
    expect(toRub(100, 'USD', { rates })).toBeCloseTo(8190.4, 6);
    expect(convertCurrencyAmount(100, 'USD', 'EUR', { rates })).toBeCloseTo(
      (100 * 81.904) / 87.5963,
      6,
    );
    expect(convertCurrencyAmount(10, 'USD', 'USD', { rates })).toBe(10);
    expect(Number.isNaN(toRub(10, 'MISSING' as never, { rates }))).toBe(true);
  });

  it('форматирует цену в локали и валюте', () => {
    const rub = formatMoney(58.4, 'RUB', { rates }, 'ru-RU');
    expect(rub).toMatch(/58,40/);
    expect(rub).toMatch(/₽/);
    const usd = formatMoney(58.4, 'USD', { rates }, 'en-US');
    expect(usd).toMatch(/\$/);
    expect(usd).toMatch(/0\.71/);
  });

  it('не принимает мусор вместо числа', () => {
    expect(parseDecimal('2 336,00')).toBe(2336);
    expect(parseDecimal('58.4')).toBe(58.4);
    expect(parseDecimal('12abc')).toBeNull();
  });

  it('у иены, воны и рупии нет лишних дробных знаков', () => {
    expect(formatMoney(86.0, 'JPY', { rates }, 'ja-JP')).not.toMatch(/[.,]0/);
    expect(formatMoney(100.0, 'KRW', { rates }, 'ko-KR')).not.toMatch(/[.,]0/);
    expect(formatMoney(100.0, 'IDR', { rates }, 'id-ID')).not.toMatch(/[.,]0/);
    expect(formatMoney(819.04, 'USD', { rates }, 'en-US')).toMatch(/\$10\.00/);
  });

  it('дата берётся по Москве, а не по локальной зоне', () => {
    expect(todayMoscow(new Date('2026-12-26T22:30:00Z'))).toBe('2026-12-27');
    expect(todayMoscow(new Date('2026-12-26T20:59:00Z'))).toBe('2026-12-26');
  });
});
