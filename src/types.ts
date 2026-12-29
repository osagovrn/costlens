export const LANGUAGES = ['ru', 'en', 'de', 'es', 'fr', 'zh'] as const;
export type Language = (typeof LANGUAGES)[number];

export const CURRENCIES = ['RUB', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'CNY', 'JPY', 'KRW', 'INR', 'IDR', 'BRL', 'TRY', 'AED', 'SAR'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const CATEGORY_IDS = ['utilities', 'fuel', 'rent', 'apartments', 'products'] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export type SubtypeId =
  | 'utilities_total'
  | 'heating'
  | 'hot_water'
  | 'cold_water'
  | 'electricity'
  | 'utility_gas'
  | 'garbage'
  | 'common'
  | 'wastewater'
  | 'internet'
  | 'capital_repair'
  | 'other'
  | 'ai92'
  | 'ai95'
  | 'ai98'
  | 'diesel'
  | 'gas'
  | 'rent_room'
  | 'rent_1'
  | 'rent_2'
  | 'rent_3'
  | 'rent_house'
  | 'apartment_m2'
  | 'groceries'
  | 'pharmacy'
  | 'products_other';

export type Unit = 'l' | 'm3' | 'kwh' | 'gcal' | 'm2' | 'm2_price' | 'month' | 'receipt';

export type RecordKind = 'demo' | 'receipts' | 'listing' | 'market';

export interface RecordSource {
  name: string;
  url?: string | null;
  date?: string | null;
  scope?: string | null;
}

export interface RecordItem {
  id: string;
  cityId: string;
  address: string;
  category: CategoryId;
  subtype: SubtypeId;
  unit: Unit;
  lat: number;
  lng: number;
  demo: boolean;
  kind: RecordKind;
  source?: RecordSource | null;
  confirmations: number;
  threshold: number;
  restricted: boolean;
  needed: number;
  latestDate: string;
  earliestDate: string;
  price: number | null;
  range: [number, number] | null;
  amount: number | null;
  quantity: number | null;
  areaM2?: number | null;
  rooms?: number | null;
  residents?: number | null;
  receiptCount?: number;
  receiptSum?: number;
}

export interface RecordFilter {
  cityId?: string;
  category?: CategoryId | 'all';
  q?: string;
}

export interface RatesPayload {
  base: 'RUB';
  date: string;
  source: string;
  sourceUrl?: string;
  fetchedAt: string;
  stale?: boolean;
  live?: boolean;
  rates: Record<Currency, number>;
}

export interface RecordInput {
  category: CategoryId;
  subtype: SubtypeId;
  cityId: string;
  address: string;
  lat: number;
  lng: number;
  amount: number;
  quantity: number;
  date: string;
  consent: true;
  areaM2?: number;
  rooms?: number;
  residents?: number;
}

export interface GeocodeSuggestion {
  label: string;
  fullLabel: string;
  lat: number;
  lng: number;
  kind: string;
}

export type DataMode = 'live' | 'offline' | 'error';

export type LocationStatus = 'idle' | 'locating' | 'auto' | 'approx' | 'denied' | 'unavailable' | 'unsupported';
