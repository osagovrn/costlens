import demoSnapshot from '../data/demo-records.json';
import fallbackRates from '../../shared/rates-fallback.json';
import type {
  CategoryId,
  Currency,
  DataMode,
  GeocodeSuggestion,
  RatesPayload,
  RecordInput,
  RecordItem,
  SubtypeId,
} from '../types';

function normalizeBase(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

const envBase = normalizeBase(import.meta.env.VITE_API_URL ?? '');
const onGithubPages =
  typeof window !== 'undefined' && window.location.hostname.toLowerCase().endsWith('.github.io');
const demoOnly = import.meta.env.VITE_DEMO_ONLY === '1' || (onGithubPages && !envBase);

/** Пустая строка означает заведомо демо-режим без запросов к API. */
export const API_BASE = envBase || (demoOnly ? '' : '/api');

export const FALLBACK_RATES = fallbackRates as unknown as RatesPayload;

export class ApiClientError extends Error {
  code: string;
  status: number;
  field?: string;
  constructor(code: string, status = 0, field?: string) {
    super(code);
    this.code = code;
    this.status = status;
    this.field = field;
  }
}

const ID_KEY = 'costlens_anon_device_v1';
let memoryId: string | null = null;

export function getContributorId(): string {
  if (memoryId) return memoryId;
  try {
    const saved = window.localStorage.getItem(ID_KEY);
    if (saved && /^[a-f0-9]{24,64}$/.test(saved)) {
      memoryId = saved;
      return saved;
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const fresh = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(ID_KEY, fresh);
    memoryId = fresh;
    return fresh;
  } catch {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    memoryId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return memoryId;
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 18000): Promise<T> {
  if (!API_BASE) throw new ApiClientError('OFFLINE', 0);
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  headers.set('X-Contributor-Id', getContributorId());
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new ApiClientError('NETWORK_ERROR', 0);
  }
  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    // empty/non-JSON body
  }
  if (!response.ok) {
    throw new ApiClientError(payload?.error?.code || `HTTP_${response.status}`, response.status, payload?.error?.field);
  }
  return payload as T;
}

export interface RecordsResult {
  records: RecordItem[];
  mode: DataMode;
}

function demoRecords(): RecordItem[] {
  return (demoSnapshot.records as unknown as RecordItem[]).map((record) => ({ ...record }));
}

export async function fetchRecords(): Promise<RecordsResult> {
  if (!API_BASE) return { records: demoRecords(), mode: 'offline' };
  try {
    const payload = await request<{ records: RecordItem[] }>('/records', {}, 12000);
    return { records: payload.records, mode: 'live' };
  } catch {
    return { records: demoRecords(), mode: 'offline' };
  }
}

export async function fetchRates(): Promise<RatesPayload> {
  if (!API_BASE) return offlineRates();
  try {
    return await request<RatesPayload>('/rates', {}, 10000);
  } catch {
    return offlineRates();
  }
}

function offlineRates(): RatesPayload {
  const fetched = Date.parse(FALLBACK_RATES.fetchedAt ?? '');
  const stale = !Number.isFinite(fetched) || Date.now() - fetched > 48 * 60 * 60 * 1000;
  return { ...FALLBACK_RATES, stale, live: false };
}

export async function submitRecord(input: RecordInput): Promise<{ recordId: string; record: RecordItem | null }> {
  if (!API_BASE) throw new ApiClientError('OFFLINE', 0);
  // Явный allowlist: даже если наверху появится лишнее поле, в сеть уйдёт только это.
  const payload = {
    category: input.category,
    subtype: input.subtype,
    cityId: input.cityId,
    address: input.address,
    lat: input.lat,
    lng: input.lng,
    amount: input.amount,
    quantity: input.quantity,
    areaM2: input.areaM2,
    rooms: input.rooms,
    residents: input.residents,
    date: input.date,
    consent: true,
  };
  return request<{ recordId: string; record: RecordItem | null }>('/records', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reportRecord(recordId: string, reason: string, comment: string): Promise<{ hidden: boolean; reports: number }> {
  return request<{ hidden: boolean; reports: number }>('/reports', {
    method: 'POST',
    body: JSON.stringify({ recordId, reason, comment }),
  });
}

export async function geocodeAddress(q: string, cityId: string): Promise<GeocodeSuggestion[]> {
  if (!API_BASE) throw new ApiClientError('OFFLINE', 0);
  const params = new URLSearchParams({ q, city: cityId });
  const payload = await request<{ suggestions: GeocodeSuggestion[] }>(`/geocode?${params}`, {}, 15000);
  return payload.suggestions;
}

export interface LocateResult {
  supported: boolean;
  exact?: boolean;
  source?: 'nearest' | 'reverse';
  countryId?: string;
  cityId?: string;
  distanceKm?: number;
  detectedLocality?: string | null;
  detectedCountry?: string | null;
  countryCode?: string;
  nearest?: { countryId: string; cityId: string; distanceKm: number };
}

export async function locateCoords(lat: number, lng: number): Promise<LocateResult> {
  if (!API_BASE) throw new ApiClientError('OFFLINE', 0);
  const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
  return request<LocateResult>(`/locate?${params}`, {}, 18000);
}

export function fallbackRatesForUi(): RatesPayload {
  return offlineRates();
}

export type { CategoryId, Currency, SubtypeId };
