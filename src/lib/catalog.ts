import raw from '../../shared/catalog.json';
import { CATEGORY_IDS, CURRENCIES, LANGUAGES, type CategoryId, type Currency, type Language, type SubtypeId, type Unit } from '../types';

export interface City {
  id: string;
  countryId: string;
  name: string;
  center: { lat: number; lng: number };
  zoom: number;
  radiusKm: number;
}

export interface Country {
  id: string;
  code: string;
  currency: Currency;
  defaultCityId: string;
  languages: string[];
  ocr: string[];
}

interface Category {
  id: CategoryId;
  threshold: number;
  icon: string;
}

interface SubtypeSpec {
  category: CategoryId;
  unit: Unit;
  range: [number, number];
}

interface Catalog {
  version: number;
  currency: 'RUB';
  currencies: string[];
  currencyByLanguage: Record<Language, Currency>;
  defaultCountryByLanguage: Record<Language, string>;
  locales: Record<Language, string>;
  countries: Country[];
  cities: City[];
  categories: Category[];
  subtypes: Record<SubtypeId, SubtypeSpec>;
  quantityRanges: Record<Unit, [number, number]>;
  amountRange: [number, number];
  reasons: string[];
}

const catalog = raw as unknown as Catalog;

export const CITIES = catalog.cities;
export const CITY_IDS = CITIES.map((city) => city.id);
export const COUNTRIES = catalog.countries;
export const COUNTRIES_BY_ID = new Map(COUNTRIES.map((country) => [country.id, country]));
export const CITIES_BY_ID = new Map(CITIES.map((city) => [city.id, city]));
export const CATEGORIES = catalog.categories;
/** Пока показываем только ЖКХ и бензин; аренда, квартиры и продукты скрыты. */
export const VISIBLE_CATEGORIES = CATEGORIES.filter(
  (item) => item.id === 'utilities' || item.id === 'fuel',
);

export function isVisibleCategory(value: string): boolean {
  return value === 'utilities' || value === 'fuel';
}
export const SUBTYPES = catalog.subtypes;
export const SUBTYPE_IDS = Object.keys(catalog.subtypes) as SubtypeId[];
export const DEFAULT_CURRENCY = catalog.currencyByLanguage;
export const DEFAULT_COUNTRY_BY_LANGUAGE = catalog.defaultCountryByLanguage;
export const LOCALES = catalog.locales;
export const CURRENCY_CODES = CURRENCIES;
export const LANGUAGE_CODES = LANGUAGES;
export const CATEGORY_CODES = CATEGORY_IDS;
export const QUANTITY_RANGES = catalog.quantityRanges;
export const AMOUNT_RANGE = catalog.amountRange;

export function getCity(cityId: string | null | undefined): City {
  return (cityId ? CITIES_BY_ID.get(cityId) : undefined) ?? CITIES[0];
}

export function getCountry(countryId: string | null | undefined): Country {
  return (countryId ? COUNTRIES_BY_ID.get(countryId) : undefined) ?? COUNTRIES[0];
}

export function citiesForCountry(countryId: string): City[] {
  return CITIES.filter((city) => city.countryId === countryId);
}

export function countryForCity(cityId: string): Country {
  return getCountry(getCity(cityId).countryId);
}

export function currencyForCountry(countryId: string): Currency {
  return getCountry(countryId).currency;
}

export function isCountry(value: string): boolean {
  return COUNTRIES_BY_ID.has(value);
}

export function flagEmoji(code: string): string {
  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

const regionNamesCache = new Map<string, Intl.DisplayNames | null>();

/** Название страны из ISO-кода через Intl.DisplayNames — без 19×6 переводов в словарях. */
export function countryName(countryOrId: string | Country, locale: string): string {
  const country = typeof countryOrId === 'string' ? getCountry(countryOrId) : countryOrId;
  try {
    let names = regionNamesCache.get(locale);
    if (names === undefined) {
      names = new Intl.DisplayNames([locale], { type: 'region' });
      regionNamesCache.set(locale, names);
    }
    return names?.of(country.code) ?? country.code;
  } catch {
    return country.code;
  }
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (value: number) => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(s));
}

export function nearestCity(lat: number, lng: number): { city: City; country: Country; distanceKm: number } {
  let best = CITIES[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const city of CITIES) {
    const distance = haversineKm({ lat, lng }, city.center);
    if (distance < bestDistance) {
      best = city;
      bestDistance = distance;
    }
  }
  return { city: best, country: getCountry(best.countryId), distanceKm: Math.round(bestDistance) };
}

export function defaultLocationForLanguage(lang: Language): { countryId: string; cityId: string } {
  const country = getCountry(DEFAULT_COUNTRY_BY_LANGUAGE[lang]);
  return { countryId: country.id, cityId: country.defaultCityId };
}

export function subtypesForCategory(category: CategoryId | '' | null): SubtypeId[] {
  if (!category) return [];
  return SUBTYPE_IDS.filter((id) => SUBTYPES[id].category === category);
}

export function getSubtypeSpec(id: SubtypeId): SubtypeSpec {
  return SUBTYPES[id];
}

export function thresholdFor(category: CategoryId): number {
  return CATEGORIES.find((item) => item.id === category)?.threshold ?? 1;
}

export function isCategory(value: string): value is CategoryId {
  return (CATEGORY_IDS as readonly string[]).includes(value);
}

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as readonly string[]).includes(value);
}

export function isCurrency(value: string): value is Currency {
  return (CURRENCIES as readonly string[]).includes(value);
}
