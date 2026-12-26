import { describe, expect, it } from 'vitest';
import { extractNumbers, parseNumberToken, parseReceipt } from './parser';

const TODAY = '2026-12-26';

describe('числа из OCR', () => {
  it('понимает русскую и международную запись', () => {
    expect(parseNumberToken('2 336,00')).toBe(2336);
    expect(parseNumberToken('2,336.00')).toBe(2336);
    expect(parseNumberToken('58,40')).toBe(58.4);
    expect(parseNumberToken('1.234,56')).toBe(1234.56);
    expect(parseNumberToken('40.000')).toBe(40);
    expect(parseNumberToken('1.234.567')).toBe(1234567);
  });
  it('не склеивает соседние числа через пробел', () => {
    expect(extractNumbers('АИ-95 58.40 40.000 2336.00')).toEqual([95, 58.4, 40, 2336]);
    expect(extractNumbers('ИТОГО 2 336,00')).toEqual([2336]);
  });
});

describe('разбор чека', () => {
  it('топливо: итог, литры, дата и тип', () => {
    const text = [
      'ДЕМО-ЧЕК · НЕ РЕАЛЬНЫЙ ДОКУМЕНТ',
      'АЗС «СЕВЕР»',
      'Кассовый чек № 0042',
      'Дата: 20.12.2026',
      'АИ-95 58,40 ₽/л',
      'Количество 40,000 л',
      'ИТОГО К ОПЛАТЕ 2 336,00 ₽',
      'Карта: 4111 1111 1111 1111',
      'Покупатель: Иванов Иван, кв. 15',
    ].join('\n');
    const result = parseReceipt(text, TODAY);
    expect(result.category).toBe('fuel');
    expect(result.subtype).toBe('ai95');
    expect(result.amount).toBe(2336);
    expect(result.quantity).toBe(40);
    expect(result.date).toBe('2026-12-20');
    expect(result.dateRecognized).toBe(true);
    expect(result.notes).not.toContain('discount');
    expect(result.piiCounts.card).toBe(1);
    expect(result.piiCounts.apartment).toBe(1);
    expect(result.piiCounts.name).toBe(1);
  });

  it('топливо: скидка учитывается по фактическому итогу', () => {
    const text = 'АЗС\nАИ-95 58,40 руб/л\n40 л\nСкидка 36,00\nИТОГО К ОПЛАТЕ 2 300,00';
    const result = parseReceipt(text, TODAY);
    expect(result.subtype).toBe('ai95');
    expect(result.amount).toBe(2300);
    expect(result.quantity).toBe(40);
    expect(result.notes).toContain('discount');
  });

  it('топливо: сумма и объём досчитываются, если одно поле потеряно', () => {
    const totalMissing = parseReceipt('АЗС\nАИ-92 52,10 ₽/л\n35 л\nДата 19.12.2026', TODAY);
    expect(totalMissing.subtype).toBe('ai92');
    expect(totalMissing.amount).toBeCloseTo(1823.5, 2);
    expect(totalMissing.quantity).toBe(35);
    expect(totalMissing.notes).toContain('estimatedTotal');

    const quantityMissing = parseReceipt('АЗС\nАИ-95 58,40 ₽/л\nИТОГО 2 336,00', TODAY);
    expect(quantityMissing.amount).toBe(2336);
    expect(quantityMissing.quantity).toBe(40);
    expect(quantityMissing.notes).toContain('estimatedQuantity');
  });

  it('дизель и газ различаются', () => {
    expect(parseReceipt('АЗС\nДТ 64,80 руб/л\n50 л\nИТОГО 3240,00', TODAY).subtype).toBe('diesel');
    expect(parseReceipt('АЗС ГАЗПРОМНЕФТЬ\nПропан 24,50 ₽/л\n40 л\nИТОГО 980,00', TODAY).subtype).toBe('gas');
  });

  it('ЖКХ: итог за месяц и площадь', () => {
    const text = [
      'КВИТАНЦИЯ ЖКХ',
      'Площадь квартиры 54,00 м²',
      'Содержание жилого помещения 3 200,00',
      'Отопление 2 400,00',
      'ХВС 500,00',
      'ГВС 300,00',
      'ИТОГО К ОПЛАТЕ 6 400,00 ₽',
    ].join('\n');
    const result = parseReceipt(text, TODAY);
    expect(result.category).toBe('utilities');
    expect(result.subtype).toBe('utilities_total');
    expect(result.amount).toBe(6400);
    expect(result.quantity).toBe(54);
  });

  it('электроэнергия: кВт·ч и сумма', () => {
    const result = parseReceipt('ЭЛЕКТРОЭНЕРГИЯ\nРасход 280 кВт·ч\nИТОГО 1 960,00', TODAY);
    expect(result.subtype).toBe('electricity');
    expect(result.amount).toBe(1960);
    expect(result.quantity).toBe(280);
  });

  it('отопление: Гкал', () => {
    const result = parseReceipt('ОТОПЛЕНИЕ\nОбъём 1,24 Гкал\nИТОГО 3 720,00', TODAY);
    expect(result.subtype).toBe('heating');
    expect(result.amount).toBe(3720);
    expect(result.quantity).toBe(1.24);
  });

  it('продуктовый чек: сумма и одна позиция «чек»', () => {
    const result = parseReceipt('СУПЕРМАРКЕТ\nХлеб 50,00\nМолоко 120,00\nИТОГО 1 850,00', TODAY);
    expect(result.category).toBe('products');
    expect(result.subtype).toBe('groceries');
    expect(result.amount).toBe(1850);
    expect(result.quantity).toBe(1);
  });

  it('неизвестный документ — ручной режим, без выдуманного типа', () => {
    const result = parseReceipt('Некий документ без итога и категории', TODAY);
    expect(result.category).toBeNull();
    expect(result.subtype).toBeNull();
    expect(result.notes).toContain('manual');
  });

  it('дата: приоритет подписи, будущие и старые даты игнорируются', () => {
    const result = parseReceipt('АЗС АИ-95 58,40\n40 л\nИТОГО 2336,00\nДействует до 31.12.2026\nДата чека 01.12.2026', TODAY);
    expect(result.date).toBe('2026-12-01');
    const old = parseReceipt('АЗС АИ-95\nДата 01.01.2024\nИТОГО 2336,00', TODAY);
    expect(old.dateRecognized).toBe(false);
    expect(old.date).toBe(TODAY);
  });

  it('ЖКХ без площади оставляет количество пустым', () => {
    const result = parseReceipt('КВИТАНЦИЯ ЖКХ\nСодержание жилого помещения\nИТОГО К ОПЛАТЕ 6 400,00', TODAY);
    expect(result.category).toBe('utilities');
    expect(result.amount).toBe(6400);
    expect(result.quantity).toBeNull();
    expect(result.notes).toContain('noQuantity');
  });
});

describe('многоязычные чеки', () => {
  it('английский: AI-95, литры, TOTAL и дата', () => {
    const result = parseReceipt(
      'COSTLENS DEMO RECEIPT\nPETROL STATION\nAI-95 40.00 L\nTOTAL 70.00 EUR\nDATE 20.12.2026',
      TODAY,
    );
    expect(result.category).toBe('fuel');
    expect(result.subtype).toBe('ai95');
    expect(result.quantity).toBe(40);
    expect(result.amount).toBe(70);
    expect(result.date).toBe('2026-12-20');
    expect(result.dateRecognized).toBe(true);
  });

  it('немецкий: BENZIN 95, SUMME и дата', () => {
    const result = parseReceipt(
      'COSTLENS DEMO BELEG\nTANKSTELLE BERLIN\nBENZIN 95 40 LITER\nSUMME 70,00 EUR\nDATUM 20.12.2026',
      TODAY,
    );
    expect(result.category).toBe('fuel');
    expect(result.subtype).toBe('ai95');
    expect(result.quantity).toBe(40);
    expect(result.amount).toBe(70);
    expect(result.date).toBe('2026-12-20');
  });

  it('китайский OCR с пробелами: 95号汽油, 40升, 合计 и 日期', () => {
    const result = parseReceipt(
      '加 油 站 消费 小 票\n95 号 汽油 40 升\n合计 320 元\n日 期 2026-12-20',
      TODAY,
    );
    expect(result.category).toBe('fuel');
    expect(result.subtype).toBe('ai95');
    expect(result.quantity).toBe(40);
    expect(result.amount).toBe(320);
    expect(result.date).toBe('2026-12-20');
    expect(result.dateRecognized).toBe(true);
  });

  it('японский OCR с пробелами: レギュラー, リットル, 合計 и 年月日', () => {
    const result = parseReceipt(
      'ガソリン スタ ンド 領収 書\nレギ ュ ラ ー 40 リ ッ ト ル\n合計 6800 円\n2026 年 12 月 20 日',
      TODAY,
    );
    expect(result.category).toBe('fuel');
    expect(result.subtype).toBe('ai92');
    expect(result.quantity).toBe(40);
    expect(result.amount).toBe(6800);
    expect(result.date).toBe('2026-12-20');
    expect(result.dateRecognized).toBe(true);
  });
});
