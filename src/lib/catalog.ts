import raw from '../../shared/catalog.json';
import { CATEGORY_IDS, CURRENCIES, LANGUAGES, type CategoryId, type Currency, type Language, type SubtypeId, type Unit } from '../types';

interface City {
  id: 'moscow' | 'voronezh';
  name: string;
  center: { lat: number; lng: number };
  zoom: number;
  radiusKm: number;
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
  locales: Record<Language, string>;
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
export const CATEGORIES = catalog.categories;
export const SUBTYPES = catalog.subtypes;
export const SUBTYPE_IDS = Object.keys(catalog.subtypes) as SubtypeId[];
export const DEFAULT_CURRENCY = catalog.currencyByLanguage;
export const LOCALES = catalog.locales;
export const CURRENCY_CODES = CURRENCIES;
export const LANGUAGE_CODES = LANGUAGES;
export const CATEGORY_CODES = CATEGORY_IDS;
export const QUANTITY_RANGES = catalog.quantityRanges;
export const AMOUNT_RANGE = catalog.amountRange;

export function getCity(cityId: string | null | undefined): City {
  return CITIES.find((city) => city.id === cityId) ?? CITIES[0];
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
