import type { CategoryId, GeocodeSuggestion, SubtypeId } from '../types';
import { SUBTYPES, subtypesForCategory } from './catalog';
import type { ParsedReceipt, ParserNote } from './parser';
import type { PiiKind } from './privacy';

export type ReceiptCategory = 'utilities' | 'fuel';

export const RECEIPT_CATEGORIES: ReceiptCategory[] = ['utilities', 'fuel'];

export type SuggestionState = 'idle' | 'loading' | 'done' | 'empty' | 'unavailable';

/**
 * Черновик проверки. В нём нет ни фото, ни исходного текста чека:
 * только поля, которые пользователь собирается подтвердить.
 */
export interface ReceiptDraft {
  category: ReceiptCategory | '';
  subtype: SubtypeId | '';
  cityId: string;
  address: string;
  lat: number | null;
  lng: number | null;
  amount: string;
  quantity: string;
  areaM2: string;
  rooms: string;
  residents: string;
  date: string;
  consent: boolean;
  suggestions: GeocodeSuggestion[];
  suggestionState: SuggestionState;
  piiCounts: Partial<Record<PiiKind, number>>;
  notes: ParserNote[];
  source: ParsedReceipt['source'];
  dateRecognized: boolean;
  fromOcr: boolean;
  pages: number;
}

export function defaultQuantityForSubtype(subtype: SubtypeId | ''): string {
  if (!subtype) return '';
  const unit = SUBTYPES[subtype].unit;
  return unit === 'month' || unit === 'receipt' || unit === 'm2_price' ? '1' : '';
}

export function normalizeCategory(value: string | null | undefined): ReceiptCategory | '' {
  return value === 'utilities' || value === 'fuel' ? value : '';
}

export function draftFromParsed(parsed: ParsedReceipt, cityId: string, fallbackDate: string): ReceiptDraft {
  const category = normalizeCategory(parsed.category);
  const subtype =
    parsed.subtype && category && subtypesForCategory(category).includes(parsed.subtype)
      ? parsed.subtype
      : '';
  return {
    category,
    subtype,
    cityId,
    address: '',
    lat: null,
    lng: null,
    amount: parsed.amount != null ? String(parsed.amount) : '',
    quantity:
      parsed.quantity != null ? String(parsed.quantity) : defaultQuantityForSubtype(subtype),
    areaM2: '',
    rooms: '',
    residents: parsed.residents != null ? String(parsed.residents) : '',
    date: parsed.date || fallbackDate,
    consent: false,
    suggestions: [],
    suggestionState: 'idle',
    piiCounts: parsed.piiCounts,
    notes: parsed.notes,
    source: parsed.source,
    dateRecognized: parsed.dateRecognized,
    fromOcr: true,
    pages: 1,
  };
}

export function emptyDraft(cityId: string, today: string): ReceiptDraft {
  return {
    category: '',
    subtype: '',
    cityId,
    address: '',
    lat: null,
    lng: null,
    amount: '',
    quantity: '',
    areaM2: '',
    rooms: '',
    residents: '',
    date: today,
    consent: false,
    suggestions: [],
    suggestionState: 'idle',
    piiCounts: {},
    notes: ['manual'],
    source: 'unknown',
    dateRecognized: true,
    fromOcr: false,
    pages: 0,
  };
}

export function changeSubtypeInDraft(draft: ReceiptDraft, next: SubtypeId | ''): ReceiptDraft {
  const oldUnit = draft.subtype ? SUBTYPES[draft.subtype].unit : null;
  const nextUnit = next ? SUBTYPES[next].unit : null;
  let quantity = draft.quantity;
  if (nextUnit === 'month' || nextUnit === 'receipt') {
    quantity = '1';
  } else if (oldUnit === 'month' || oldUnit === 'receipt') {
    quantity = '';
  }
  return { ...draft, subtype: next, quantity };
}
