import { describe, expect, it } from 'vitest';
import { parseReceipt } from './parser';

describe('объединённая квитанция из публичного примера', () => {
  it('берёт первый итог и площадь, распознаёт месяц и предупреждает об объединённой квитанции', () => {
    const text = [
      'Платежный документ за декабрь 2024 года',
      'Площадь: 54 м2. Кол-во проживающих: 3 чел. Доля МОП 5м2',
      'Холодное водоснабжение м3 9,00 74,39 669,47',
      'Электроснабжение кВтч. 300 3,78 1 134,36',
      'Газоснабжение м3 20,68 7,94 164,15',
      'Водоотведение м3 12 86,81 1 041,77',
      'Отопление Гкал. 1,377 2 075,56 2 858,05',
      'Итого 10 240,16',
      'Платежный документ за июль 2025 года',
      'Площадь: 54 м2. Доля МОП 5м2',
      'Итого 11 098,96',
    ].join('\n');
    const p = parseReceipt(text, '2026-12-26');
    expect(p.category).toBe('utilities');
    expect(p.subtype).toBe('utilities_total');
    expect(p.amount).toBe(10240.16);
    expect(p.quantity).toBe(54);
    expect(p.residents).toBe(3);
    expect(p.date).toBe('2024-12-31');
    expect(p.dateRecognized).toBe(true);
    expect(p.notes).toContain('combined');
  });
});

describe('зарубежная топливная квитанция Shell (США)', () => {
  it('понимает UNLD, галлоны и цену за галлон', () => {
    const text = [
      'SHELL V-POWER',
      'SALES RECEIPT',
      'SHELL',
      '2029 S SAGINAW',
      'MIDLAND MI 48640',
      'DATE06/21/06 4:01PM',
      'MASTERCARD',
      'PUMP PRODUCT $/G',
      '04 UNLD $2.969',
      'GALLONS FUEL TOTAL',
      '6.736 $ 20.00',
    ].join('\n');
    const p = parseReceipt(text, '2026-12-26');
    expect(p.category).toBe('fuel');
    expect(p.subtype).toBe('ai95');
    expect(p.amount).toBe(20);
    expect(p.quantity).toBeCloseTo(25.495, 2);
    expect(p.notes).not.toContain('noQuantity');
    expect(p.notes).not.toContain('discount');
  });
});
