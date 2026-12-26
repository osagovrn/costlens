import { describe, expect, it } from 'vitest';
import {
  CITIES,
  COUNTRIES,
  CURRENCY_CODES,
  QUANTITY_RANGES,
  SUBTYPES,
  VISIBLE_CATEGORIES,
  defaultLocationForLanguage,
  getCountry,
  nearestCity,
} from './catalog';
import { CURRENCIES, type Currency } from '../types';

describe('каталог стран, городов и валют', () => {
  it('у каждой страны и города есть валидная валюта и город по умолчанию', () => {
    expect(COUNTRIES.length).toBe(19);
    expect(CITIES.length).toBe(35);
    for (const country of COUNTRIES) {
      expect(CURRENCIES).toContain(country.currency);
      expect(country.ocr).toContain('eng');
      expect(getCountry(country.id).defaultCityId).toBe(country.defaultCityId);
      expect(CITIES.some((city) => city.id === country.defaultCityId && city.countryId === country.id)).toBe(true);
    }
    for (const city of CITIES) {
      expect(COUNTRIES.some((country) => country.id === city.countryId)).toBe(true);
    }
    expect([...CURRENCY_CODES].sort()).toEqual([...CURRENCIES].sort());
    expect(new Set<Currency>(CURRENCIES).size).toBe(CURRENCIES.length);
  });

  it('находит ближайший поддерживаемый город по координатам', () => {
    expect(nearestCity(52.52, 13.405).city.id).toBe('berlin');
    expect(nearestCity(35.6762, 139.6503).city.id).toBe('tokyo');
    expect(nearestCity(-33.8688, 151.2093).city.id).toBe('sydney');
    expect(nearestCity(52.52, 13.405).distanceKm).toBe(0);
  });

  it('даёт запасную страну по языку интерфейса', () => {
    expect(defaultLocationForLanguage('ru')).toEqual({ countryId: 'ru', cityId: 'moscow' });
    expect(defaultLocationForLanguage('en')).toEqual({ countryId: 'us', cityId: 'new_york' });
    expect(defaultLocationForLanguage('zh')).toEqual({ countryId: 'cn', cityId: 'beijing' });
  });

  it('временно видны только ЖКХ и бензин; аренда, квартиры и продукты скрыты', () => {
    const ids = VISIBLE_CATEGORIES.map((category) => category.id);
    expect(ids).toEqual(['utilities', 'fuel']);
    expect(ids).not.toContain('apartments');
    expect(ids).not.toContain('rent');
    expect(ids).not.toContain('products');
    // Скрытые категории и их подтипы оставлены в каталоге на будущее.
    expect(SUBTYPES.apartment_m2.category).toBe('apartments');
    expect(SUBTYPES.apartment_m2.unit).toBe('m2_price');
    expect(QUANTITY_RANGES.m2_price).toEqual([1, 1]);
    expect(SUBTYPES.apartment_m2.range[0]).toBeLessThan(SUBTYPES.apartment_m2.range[1]);
  });
});
