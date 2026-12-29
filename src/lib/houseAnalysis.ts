import type { RecordItem, SubtypeId } from '../types';

/** Строки квитанции, которые показываем отдельно в анализе дома. */
export const UTILITY_LINE_SUBTYPES = [
  'heating',
  'hot_water',
  'cold_water',
  'electricity',
  'utility_gas',
  'garbage',
  'common',
  'wastewater',
  'internet',
  'capital_repair',
  'other',
] as const;
export type UtilityLineSubtype = (typeof UTILITY_LINE_SUBTYPES)[number];

/** Номер квартиры не участвует в ключе: только город и адрес дома. */
export function houseAddressKey(address: string): string {
  return address
    .normalize('NFKC')
    .trim()
    .toLocaleLowerCase('ru-RU')
    .replace(/ё/g, 'е')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function houseKey(record: Pick<RecordItem, 'cityId' | 'address'>): string {
  return `${record.cityId}|${houseAddressKey(record.address)}`;
}

export interface UtilityHouseOption {
  key: string;
  address: string;
  hasReceipts: boolean;
  receipts: number;
}

export interface HouseAnalysis {
  key: string;
  address: string;
  cityId: string;
  receiptRecords: RecordItem[];
  sourceRecord: RecordItem | null;
  total: RecordItem | null;
  lines: Array<{ subtype: UtilityLineSubtype; record: RecordItem }>;
  areaM2: number | null;
  rooms: number | null;
  residents: number | null;
  receipts: number;
  authors: number;
  latestDate: string | null;
  totalReceiptSum: number | null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function receiptCount(record: RecordItem): number {
  return Math.max(1, Number(record.receiptCount) || record.confirmations || 1);
}

/** Уникальные дома города для выпадающего списка «Дом для анализа». */
export function utilityHouses(records: RecordItem[], cityId: string): UtilityHouseOption[] {
  const groups = new Map<string, { key: string; address: string; hasReceipts: boolean; receipts: number }>();
  for (const record of records) {
    if (record.cityId !== cityId || record.category !== 'utilities') continue;
    const key = houseKey(record);
    let group = groups.get(key);
    if (!group) {
      group = { key, address: record.address, hasReceipts: false, receipts: 0 };
      groups.set(key, group);
    }
    if (!record.source) {
      group.hasReceipts = true;
      group.receipts += receiptCount(record);
      group.address = record.address;
    }
  }
  return [...groups.values()].sort((a, b) => {
    if (a.hasReceipts !== b.hasReceipts) return a.hasReceipts ? -1 : 1;
    return a.address.localeCompare(b.address, 'ru-RU');
  });
}

/**
 * Собирает всё, что известно о доме, из уже полученных записей.
 * Важно: суммы — медианы отдельных квитанций, а не сумма по всем квартирам;
 * строки и итог могут быть из разных месяцев, поэтому итог не пересчитываем.
 */
export function buildHouseAnalysis(
  records: RecordItem[],
  cityId: string,
  selectedKey?: string | null,
): HouseAnalysis | null {
  const houses = utilityHouses(records, cityId);
  if (!houses.length) return null;
  const selected = houses.find((house) => house.key === selectedKey) ?? houses[0];
  const all = records.filter(
    (record) => record.cityId === cityId && record.category === 'utilities' && houseKey(record) === selected.key,
  );
  const receiptRecords = all.filter((record) => !record.source);
  const sourceRecord = all.find((record) => Boolean(record.source)) ?? null;
  const total = receiptRecords.find((record) => record.subtype === 'utilities_total') ?? null;
  const lines = UTILITY_LINE_SUBTYPES.flatMap((subtype) => {
    const record = receiptRecords.find((item) => item.subtype === subtype);
    return record ? [{ subtype, record }] : [];
  });
  const areas = receiptRecords
    .map((record) => record.areaM2 ?? (record.subtype === 'utilities_total' ? record.quantity : null))
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const roomValues = receiptRecords
    .map((record) => record.rooms)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const residentValues = receiptRecords
    .map((record) => record.residents)
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const areaMedian = median(areas);
  const roomsMedian = median(roomValues);
  const authors = receiptRecords.reduce((max, record) => Math.max(max, record.confirmations), 0);
  // Площадь, комнаты и число проживающих — квази-идентификаторы. Как и суммы,
  // показываем их только после трёх независимых подтверждений.
  const enoughAuthors = authors >= 3;
  return {
    key: selected.key,
    address: receiptRecords[0]?.address ?? sourceRecord?.address ?? selected.address,
    cityId,
    receiptRecords,
    sourceRecord,
    total,
    lines,
    areaM2: enoughAuthors && areaMedian != null ? Math.round(areaMedian * 10) / 10 : null,
    rooms: enoughAuthors && roomsMedian != null ? Math.round(roomsMedian) : null,
    residents: enoughAuthors && residentValues.length ? Math.round(median(residentValues) ?? 0) : null,
    receipts: receiptRecords.reduce((sum, record) => sum + receiptCount(record), 0),
    authors,
    latestDate: receiptRecords.reduce<string | null>(
      (latest, record) => (!latest || record.latestDate > latest ? record.latestDate : latest),
      null,
    ),
    totalReceiptSum:
      total && typeof total.receiptSum === 'number'
        ? Math.round(total.receiptSum * 100) / 100
        : null,
  };
}

/**
 * Сумма для подписи на карте.
 * Для дома с квитанциями — сумма всех загруженных итогов (receiptSum),
 * если итог не загружен — сумма не выдумывается. Для ориентира Numbeo — его сумма.
 */
export function houseMapAmount(house: HouseAnalysis | null): number | null {
  if (!house) return null;
  if (!house.receiptRecords.length) return house.sourceRecord?.amount ?? null;
  return house.totalReceiptSum ?? house.total?.amount ?? null;
}
