import { describe, expect, it } from 'vitest';
import { buildHouseAnalysis, houseKey, houseMapAmount, utilityHouses } from './houseAnalysis';
import type { RecordItem, SubtypeId } from '../types';

function rec(partial: Partial<RecordItem> & { subtype: SubtypeId; address: string }): RecordItem {
  return {
    id: `id_${partial.subtype}_${partial.address}`,
    cityId: 'voronezh',
    category: 'utilities',
    unit: 'm2',
    lat: 51.66,
    lng: 39.2,
    demo: false,
    kind: 'receipts',
    confirmations: 3,
    threshold: 3,
    restricted: false,
    needed: 0,
    latestDate: '2026-12-01',
    earliestDate: '2026-11-01',
    price: 100,
    range: [100, 100],
    amount: 8000,
    quantity: 80,
    receiptCount: 3,
    ...partial,
  } as RecordItem;
}

describe('анализ квитанций ЖКХ', () => {
  const flatA = 'улица Мира, 10';
  const flatB = 'улица Мира, 12';

  const records: RecordItem[] = [
    rec({ subtype: 'utilities_total', address: flatA, areaM2: 50, rooms: 2, residents: 3, amount: 8000, quantity: 50, receiptCount: 3, receiptSum: 16000 }),
    rec({ subtype: 'heating', address: flatA, areaM2: 50, rooms: 2, amount: 2400, receiptCount: 3 }),
    rec({ subtype: 'hot_water', address: flatA, areaM2: 50, rooms: 2, amount: 700, receiptCount: 2, confirmations: 2 }),
    rec({ subtype: 'cold_water', address: flatA, areaM2: 50, rooms: 2, amount: 300, receiptCount: 2, confirmations: 2 }),
    rec({ subtype: 'electricity', address: flatA, areaM2: 50, rooms: 2, amount: 900, receiptCount: 3 }),
    rec({ subtype: 'utilities_total', address: flatB, source: { name: 'Numbeo', scope: 'city' }, demo: true, kind: 'market', confirmations: 1, receiptCount: 1, amount: 8775, quantity: 85, areaM2: null, rooms: null }),
  ];

  it('группирует дом без учёта регистра, пробелов и запятых', () => {
    expect(houseKey(records[0])).toBe(houseKey({ cityId: 'voronezh', address: '  Улица   Мира 10  ' }));
    const houses = utilityHouses(records, 'voronezh');
    expect(houses).toHaveLength(2);
    expect(houses[0].hasReceipts).toBe(true);
    expect(houses[0].key).toBe(houseKey(records[0]));
  });

  it('показывает площадь, комнаты, строки и итог из квитанций', () => {
    const a = buildHouseAnalysis(records, 'voronezh', houseKey(records[0]))!;
    expect(a.address).toBe(flatA);
    expect(a.areaM2).toBe(50);
    expect(a.rooms).toBe(2);
    expect(a.residents).toBe(3);
    expect(a.total?.amount).toBe(8000);
    expect(a.lines.map((line) => line.subtype)).toEqual(['heating', 'hot_water', 'cold_water', 'electricity']);
    expect(a.lines.map((line) => line.record.amount)).toEqual([2400, 700, 300, 900]);
    expect(a.receipts).toBe(13);
    expect(a.authors).toBe(3);
    expect(a.sourceRecord).toBeNull();
    expect(a.totalReceiptSum).toBe(16000);
    expect(houseMapAmount(a)).toBe(16000);
  });

  it('не выдаёт Numbeo за квитанцию дома и не смешивает соседние дома', () => {
    const b = buildHouseAnalysis(records, 'voronezh', houseKey(records[5]))!;
    expect(b.address).toBe(flatB);
    expect(b.receiptRecords).toHaveLength(0);
    expect(b.sourceRecord?.source?.name).toBe('Numbeo');
    expect(houseMapAmount(b)).toBe(8775);
  });

  it('не показывает сумму для дома без итога квитанции', () => {
    const withoutTotal = records.filter(
      (record) => record.subtype !== 'utilities_total' || record.address === flatB,
    );
    const a = buildHouseAnalysis(withoutTotal, 'voronezh', houseKey(records[0]))!;
    expect(a.totalReceiptSum).toBeNull();
    expect(houseMapAmount(a)).toBeNull();
  });

  it('без выбора выбирает дом с квитанциями, а не городской ориентир', () => {
    const a = buildHouseAnalysis(records, 'voronezh', null)!;
    expect(a.key).toBe(houseKey(records[0]));
    expect(a.receipts).toBeGreaterThan(0);
  });

  it('скрывает квази-идентификаторы дома до трёх независимых авторов', () => {
    const single = records.map((record) => ({ ...record, confirmations: 1 }));
    const a = buildHouseAnalysis(single, 'voronezh', houseKey(records[0]))!;
    expect(a.authors).toBe(1);
    expect(a.areaM2).toBeNull();
    expect(a.rooms).toBeNull();
    expect(a.residents).toBeNull();
  });
});
