import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findPii,
  normalizeAddress,
  validateObservation,
  validateReport,
} from '../validation.mjs';
import { parseCbrXml } from '../../scripts/update-rates.mjs';

const TODAY = '2026-12-26';
const base = {
  category: 'fuel',
  subtype: 'ai95',
  cityId: 'voronezh',
  address: 'улица Плехановская, 42',
  lat: 51.6625,
  lng: 39.1975,
  amount: 2336,
  quantity: 40,
  date: '2026-12-20',
  consent: true,
};

test('валидный чек топлива нормализуется', () => {
  const result = validateObservation(base, { today: TODAY });
  assert.equal(result.ok, true);
  assert.equal(result.value.category, 'fuel');
  assert.equal(result.value.unit, 'l');
  assert.equal(result.value.normalized, 58.4);
});

test('валидный итог ЖКХ считается за м²', () => {
  const result = validateObservation(
    {
      ...base,
      category: 'utilities',
      subtype: 'utilities_total',
      amount: 6400,
      quantity: 54,
    },
    { today: TODAY },
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.unit, 'm2');
  assert.equal(result.value.normalized, 118.52);
});

test('лишние поля и PII-поля отклоняются', () => {
  assert.equal(validateObservation({ ...base, rawText: 'ФИО Иванов Иван' }, { today: TODAY }).code, 'PII_FIELD');
  assert.equal(validateObservation({ ...base, image: 'data:image/jpeg;base64,AA' }, { today: TODAY }).code, 'PII_FIELD');
  assert.equal(validateObservation({ ...base, nickname: 'x' }, { today: TODAY }).code, 'INVALID_FIELDS');
});

test('квартира, телефон, email и карта не проходят в адрес', () => {
  for (const address of [
    'улица Мира, 42, кв. 5',
    'Москва, ул. Мира, 42, квартира 17',
    'улица Мира, 42, +7 999 123-45-67',
    'улица Мира, 42, test@example.com',
    'улица Мира, 42, карта 4111 1111 1111 1111',
    'ФИО: Иванов Иван, улица Мира, 42',
  ]) {
    const result = validateObservation({ ...base, address }, { today: TODAY });
    assert.equal(result.ok, false, address);
    assert.equal(result.code, 'PII_IN_ADDRESS', address);
  }
  assert.deepEqual(findPii('Плательщик: Иванов Иван, кв. 7').sort(), ['apartment', 'name']);
  assert.equal(findPii('Карта: 4111 1111 1111 1111').includes('phone'), false);
  assert.equal(findPii('Телефон: +7 999 123-45-67').includes('phone'), true);
});

test('адрес нормализуется без потери дома', () => {
  assert.equal(normalizeAddress('  улица   Мира,  42  '), 'улица Мира, 42');
  const result = validateObservation({ ...base, address: '  улица   Мира,  42  ' }, { today: TODAY });
  assert.equal(result.ok, true);
  assert.equal(result.value.address, 'улица Мира, 42');
});

test('числовые границы, даты, согласие и город проверяются', () => {
  assert.equal(validateObservation({ ...base, consent: false }, { today: TODAY }).code, 'CONSENT_REQUIRED');
  assert.equal(validateObservation({ ...base, amount: 0 }, { today: TODAY }).code, 'INVALID_AMOUNT');
  assert.equal(validateObservation({ ...base, quantity: -1 }, { today: TODAY }).code, 'INVALID_QUANTITY');
  assert.equal(validateObservation({ ...base, amount: 1, quantity: 40 }, { today: TODAY }).code, 'OUT_OF_RANGE');
  assert.equal(validateObservation({ ...base, date: '2026-12-28' }, { today: TODAY }).code, 'FUTURE_DATE');
  assert.equal(validateObservation({ ...base, date: '2024-01-01' }, { today: TODAY }).code, 'TOO_OLD');
  assert.equal(validateObservation({ ...base, date: '2026-02-30' }, { today: TODAY }).code, 'INVALID_DATE');
  assert.equal(validateObservation({ ...base, lat: 55.75, lng: 37.61 }, { today: TODAY }).code, 'OUTSIDE_CITY');
  assert.equal(validateObservation({ ...base, category: 'rent' }, { today: TODAY }).code, 'INVALID_CATEGORY');
  assert.equal(validateObservation({ ...base, category: 'bad', subtype: 'nope' }, { today: TODAY }).code, 'INVALID_SUBTYPE');
});

test('без согласия и с чужими полями жалоба не принимается', () => {
  const ok = validateReport({ recordId: 'g_' + 'a'.repeat(24), reason: 'wrong_price', comment: 'Цена выше на 3 рубля' });
  assert.equal(ok.ok, true);
  assert.equal(validateReport({ recordId: 'x', reason: 'wrong_price' }).code, 'INVALID_RECORD_ID');
  assert.equal(validateReport({ recordId: 'g_' + 'a'.repeat(24), reason: 'nope' }).code, 'INVALID_REASON');
  assert.equal(
    validateReport({ recordId: 'g_' + 'a'.repeat(24), reason: 'other', comment: 'звоните +7 999 111-22-33' }).code,
    'PII_IN_COMMENT',
  );
  assert.equal(validateReport({ recordId: 'g_' + 'a'.repeat(24), reason: 'other', reporter: 'x' }).code, 'INVALID_FIELDS');
});

test('парсер ЦБ читает дату и курсы из официального XML', () => {
  const xml = `<?xml version="1.0" encoding="windows-1251"?><ValCurs Date="26.12.2026" name="Foreign Currency Market">
    <Valute ID="R01235"><NumCode>840</NumCode><CharCode>USD</CharCode><Nominal>1</Nominal><Name>Доллар США</Name><Value>81,9040</Value><VunitRate>81,9040</VunitRate></Valute>
    <Valute ID="R01239"><NumCode>978</NumCode><CharCode>EUR</CharCode><Nominal>1</Nominal><Name>Евро</Name><Value>87,5963</Value></Valute>
    <Valute ID="R01375"><NumCode>156</NumCode><CharCode>CNY</CharCode><Nominal>1</Nominal><Name>Юань</Name><Value>12,2364</Value></Valute>
    <Valute ID="R01035"><NumCode>826</NumCode><CharCode>GBP</CharCode><Nominal>1</Nominal><Name>Фунт</Name><Value>104,3211</Value></Valute>
    <Valute ID="R01700"><NumCode>949</NumCode><CharCode>TRY</CharCode><Nominal>10</Nominal><Name>Лира</Name><Value>15,9158</Value></Valute>
  </ValCurs>`;
  const parsed = parseCbrXml(xml, ['USD', 'EUR', 'CNY', 'GBP', 'TRY']);
  assert.equal(parsed.date, '2026-12-26');
  assert.equal(parsed.rates.USD, 81.904);
  assert.equal(parsed.rates.TRY, 1.59158);
});

test('число проживающих принимается только для ЖКХ и только целое 1–20', () => {
  const utility = { ...base, category: 'utilities', subtype: 'utilities_total', amount: 6400, quantity: 54 };
  const ok = validateObservation({ ...utility, residents: 3 }, { today: TODAY });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.residents, 3);
  for (const residents of [0, 1.5, 21, '3']) {
    assert.equal(
      validateObservation({ ...utility, residents }, { today: TODAY }).code,
      'INVALID_RESIDENTS',
    );
  }
  assert.equal(validateObservation({ ...base, residents: 3 }, { today: TODAY }).code, 'INVALID_FIELDS');
});

test('экстремальные значения отклоняются понятными кодами', () => {
  const utility = { ...base, category: 'utilities', subtype: 'utilities_total', amount: 6400, quantity: 54 };
  assert.equal(validateObservation({ ...utility, amount: 50000001 }, { today: TODAY }).code, 'INVALID_AMOUNT');
  assert.equal(validateObservation({ ...utility, amount: 500000, quantity: 54 }, { today: TODAY }).code, 'OUT_OF_RANGE');
  assert.equal(validateObservation({ ...utility, quantity: 10000 }, { today: TODAY }).code, 'INVALID_QUANTITY');
  assert.equal(validateObservation({ ...utility, areaM2: 600 }, { today: TODAY }).code, 'INVALID_AREA');
  assert.equal(validateObservation({ ...utility, rooms: 30 }, { today: TODAY }).code, 'INVALID_ROOMS');
  assert.equal(validateObservation({ ...utility, residents: 50 }, { today: TODAY }).code, 'INVALID_RESIDENTS');
  assert.equal(validateObservation({ ...utility, date: '2020-01-01' }, { today: TODAY }).code, 'TOO_OLD');
});
