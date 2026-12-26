import { describe, expect, it } from 'vitest';
import { convertFromRub, formatMoney, parseDecimal, todayMoscow } from './format';

const rates = { RUB: 1, USD: 81.904, EUR: 87.5963, CNY: 12.2364, GBP: 104.3211, TRY: 1.59158 };

describe('валюты', () => {
  it('пересчитывает рубли в валюту по курсу ЦБ', () => {
    expect(convertFromRub(8190.4, 'USD', { rates })).toBeCloseTo(100, 8);
    expect(convertFromRub(8759.63, 'EUR', { rates })).toBeCloseTo(100, 8);
    expect(convertFromRub(1223.64, 'CNY', { rates })).toBeCloseTo(100, 8);
    expect(convertFromRub(500, 'RUB', { rates })).toBe(500);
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

  it('дата берётся по Москве, а не по локальной зоне', () => {
    expect(todayMoscow(new Date('2026-12-26T22:30:00Z'))).toBe('2026-12-27');
    expect(todayMoscow(new Date('2026-12-26T20:59:00Z'))).toBe('2026-12-26');
  });
});
