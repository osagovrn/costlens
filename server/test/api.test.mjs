import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.mjs';
import { openDatabase, createRepository } from '../repo.mjs';
import { DEMO_GROUPS } from '../demo-data.mjs';
import { validateObservation } from '../validation.mjs';

const TODAY = '2026-12-26';

function makeHarness(overrides = {}) {
  const db = openDatabase(':memory:');
  const repo = createRepository(db, { hmacSecret: 'test-secret-that-is-long-enough' });
  repo.seedDemo(DEMO_GROUPS, TODAY);
  const config = {
    staticDir: null,
    allowedOrigins: ['https://allowed.example'],
    trustProxy: false,
    adminToken: 'test-admin-token',
    hmacSecret: 'test-secret-that-is-long-enough',
    seedDemo: true,
    rateReadPerMin: 1000,
    rateSubmitPerHour: 1000,
    rateReportPerHour: 1000,
    rateGeocodePerMin: 1000,
    today: () => TODAY,
    ...overrides,
  };
  const rates = {
    async get() {
      return {
        base: 'RUB',
        date: TODAY,
        source: 'ЦБ РФ',
        sourceUrl: 'https://www.cbr.ru/scripts/XML_daily.asp',
        fetchedAt: '2026-12-26T12:00:00.000Z',
        stale: false,
        live: true,
        rates: { RUB: 1, USD: 81.904, EUR: 87.5963, CNY: 12.2364, GBP: 104.3211, TRY: 1.59158 },
      };
    },
  };
  const geocoder = {
    async search(query) {
      if (query.includes('@')) return { ok: false, code: 'PII_IN_QUERY' };
      return {
        ok: true,
        suggestions: [
          { label: 'улица Плехановская, 42', fullLabel: 'Воронеж, улица Плехановская, 42', lat: 51.6625, lng: 39.1975, kind: 'house' },
        ],
      };
    },
  };
  const { server } = createApp({ config, repo, rates, geocoder, logger: () => {} });
  return { db, repo, config, server };
}

async function start(t, overrides = {}) {
  const h = makeHarness(overrides);
  await new Promise((resolve) => h.server.listen(0, '127.0.0.1', resolve));
  const port = h.server.address().port;
  t.after(async () => {
    await new Promise((resolve) => h.server.close(resolve));
    h.db.close();
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const getJson = async (p, init = {}) => {
    const response = await fetch(baseUrl + p, init);
    let body = null;
    try {
      body = await response.json();
    } catch {
      // no body
    }
    return { response, body };
  };
  const postJson = (p, body, contributor = 'contributor-0001', extra = {}) =>
    getJson(p, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Contributor-Id': contributor,
        ...(extra.headers ?? {}),
      },
      body: JSON.stringify(body),
      ...extra,
    });
  return { ...h, baseUrl, getJson, postJson, port };
}

const validFuel = {
  category: 'fuel',
  subtype: 'ai95',
  cityId: 'voronezh',
  address: 'улица Тестовая, 1',
  lat: 51.6608,
  lng: 39.2003,
  amount: 2300,
  quantity: 40,
  date: '2026-12-20',
  consent: true,
};

const validUtilities = {
  category: 'utilities',
  subtype: 'utilities_total',
  cityId: 'voronezh',
  address: 'улица Тестовая, 2',
  lat: 51.661,
  lng: 39.201,
  amount: 6000,
  quantity: 50,
  date: '2026-12-20',
  consent: true,
};

test('health, демо-записи, фильтры и курсы', async (t) => {
  const h = await start(t);
  let r = await h.getJson('/api/health');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.ok, true);
  assert.ok(r.body.counts.observations > 0);

  r = await h.getJson('/api/records?city=moscow&category=fuel');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.records.length, 1);
  const moscowAi95 = r.body.records[0];
  assert.equal(moscowAi95.cityId, 'moscow');
  assert.equal(moscowAi95.category, 'fuel');
  assert.equal(moscowAi95.subtype, 'ai95');
  assert.equal(moscowAi95.price, 75.8);
  assert.equal(moscowAi95.kind, 'market');
  assert.equal(moscowAi95.source.name, 'MultiGO');
  assert.equal(moscowAi95.source.date, '2026-12-26');
  assert.equal(moscowAi95.source.scope, 'station');
  assert.equal(moscowAi95.confirmations, 1);
  assert.match(moscowAi95.address, /Роснефть.*Рублёвское/);
  assert.equal(r.body.meta.hasDemo, true);

  r = await h.getJson('/api/records?city=moscow&category=utilities');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.records.length, 1);
  const moscowUtilities = r.body.records[0];
  assert.equal(moscowUtilities.subtype, 'utilities_total');
  assert.equal(moscowUtilities.unit, 'm2');
  assert.equal(moscowUtilities.price, 177.37);
  assert.equal(moscowUtilities.kind, 'market');
  assert.equal(moscowUtilities.restricted, false);
  assert.equal(moscowUtilities.threshold, 1);
  assert.equal(moscowUtilities.confirmations, 1);
  assert.equal(moscowUtilities.source.name, 'Numbeo');
  assert.equal(moscowUtilities.source.scope, 'city');
  assert.equal(moscowUtilities.address, 'Николоямский переулок, 3А к3, Москва');
  assert.equal(r.body.meta.hasDemo, true);

  r = await h.getJson('/api/records?city=berlin&category=fuel');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.records.length, 0);

  r = await h.getJson('/api/records?city=moscow&category=apartments');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.records.length, 0);

  r = await h.getJson('/api/locate?lat=52.52&lng=13.405');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.supported, true);
  assert.equal(r.body.exact, true);
  assert.equal(r.body.countryId, 'de');
  assert.equal(r.body.cityId, 'berlin');

  r = await h.getJson('/api/locate?lat=nope&lng=13');
  assert.equal(r.response.status, 400);
  assert.equal(r.body.error.code, 'INVALID_COORDS');

  r = await h.getJson('/api/records?city=nope');
  assert.equal(r.response.status, 400);
  assert.equal(r.body.error.code, 'INVALID_CITY');

  r = await h.getJson('/api/rates');
  assert.equal(r.response.status, 200);
  assert.equal(r.body.base, 'RUB');
  assert.equal(r.body.rates.USD, 81.904);
});

test('публикация: PII отклоняется, валидная запись появляется, дубль — 409', async (t) => {
  const h = await start(t);
  let r = await h.postJson('/api/records', { ...validFuel, rawText: 'ФИО: Иванов Иван' });
  assert.equal(r.response.status, 400);
  assert.equal(r.body.error.code, 'PII_FIELD');

  r = await h.postJson('/api/records', { ...validFuel, address: 'улица Тестовая, 1, кв. 5' });
  assert.equal(r.response.status, 422);
  assert.equal(r.body.error.code, 'PII_IN_ADDRESS');

  r = await h.postJson('/api/records', validFuel);
  assert.equal(r.response.status, 201);
  assert.equal(r.body.record.demo, false);
  assert.equal(r.body.record.category, 'fuel');
  assert.equal(r.body.record.confirmations, 1);
  assert.equal(r.body.record.price, 57.5);
  const id = r.body.recordId;

  r = await h.postJson('/api/records', validFuel, 'contributor-0001');
  assert.equal(r.response.status, 409);
  assert.equal(r.body.error.code, 'DUPLICATE');

  r = await h.getJson('/api/records/' + id);
  assert.equal(r.response.status, 200);
  assert.equal(r.body.record.address, 'улица Тестовая, 1');
  assert.equal('contributorHash' in r.body.record, false);

  r = await h.getJson('/api/records?q=' + encodeURIComponent('Тестовая'));
  assert.equal(r.body.records.length, 1);
  assert.equal(r.body.records[0].demo, false);
});

test('k-анонимность ЖКХ: цена скрыта до трёх независимых авторов', async (t) => {
  const h = await start(t);
  let r = await h.postJson('/api/records', validUtilities, 'contributor-a001');
  assert.equal(r.response.status, 201);
  const id = r.body.recordId;
  assert.equal(r.body.record.restricted, true);
  assert.equal(r.body.record.price, null);
  assert.equal(r.body.record.confirmations, 1);
  assert.equal(r.body.record.needed, 2);

  // Тот же человек присылает другой чек — это не независимое подтверждение.
  r = await h.postJson('/api/records', { ...validUtilities, amount: 6100 }, 'contributor-a001');
  assert.equal(r.response.status, 201);
  assert.equal(r.body.record.confirmations, 1);
  assert.equal(r.body.record.restricted, true);

  r = await h.postJson('/api/records', { ...validUtilities, amount: 6200 }, 'contributor-a002');
  assert.equal(r.body.record.confirmations, 2);
  assert.equal(r.body.record.restricted, true);

  r = await h.postJson('/api/records', { ...validUtilities, amount: 6300 }, 'contributor-a003');
  assert.equal(r.body.record.confirmations, 3);
  assert.equal(r.body.record.restricted, false);
  assert.ok(r.body.record.price > 0);
  assert.equal(r.body.record.id, id);
  assert.deepEqual(r.body.record.range.length, 2);
});

test('жалобы: три автора скрывают запись, личные данные — сразу; админ возвращает', async (t) => {
  const h = await start(t);
  let r = await h.postJson('/api/records', validFuel, 'contributor-b001');
  const id = r.body.recordId;

  r = await h.postJson('/api/reports', { recordId: id, reason: 'wrong_price', comment: 'Не совпадает с чеком' }, 'reporter-0001');
  assert.equal(r.response.status, 201);
  assert.equal(r.body.hidden, false);
  r = await h.postJson('/api/reports', { recordId: id, reason: 'wrong_price' }, 'reporter-0002');
  assert.equal(r.body.hidden, false);
  r = await h.postJson('/api/reports', { recordId: id, reason: 'wrong_price' }, 'reporter-0003');
  assert.equal(r.body.hidden, true);

  r = await h.getJson('/api/records/' + id);
  assert.equal(r.response.status, 404);

  r = await h.getJson('/api/admin/reports');
  assert.equal(r.response.status, 401);
  r = await h.getJson('/api/admin/reports', { headers: { Authorization: 'Bearer test-admin-token' } });
  assert.equal(r.response.status, 200);
  assert.equal(r.body.reports.length, 3);
  assert.equal('reporterHash' in r.body.reports[0], false);

  r = await h.postJson('/api/admin/groups/' + id + '/restore', {}, 'contributor-0001', {
    headers: { Authorization: 'Bearer test-admin-token' },
  });
  assert.equal(r.response.status, 200);
  r = await h.getJson('/api/records/' + id);
  assert.equal(r.response.status, 200);

  // Жалоба на персональные данные скрывает запись с первого раза.
  r = await h.postJson('/api/records', { ...validFuel, address: 'улица Тестовая, 3' }, 'contributor-b002');
  const id2 = r.body.recordId;
  r = await h.postJson('/api/reports', { recordId: id2, reason: 'personal_data' }, 'reporter-0009');
  assert.equal(r.body.hidden, true);
});

test('CORS, размер тела, content-type, геокодер и лимиты', async (t) => {
  // Две отклонённые попытки (415 и 413) тоже учитываются лимитером,
  // поэтому для двух валидных публикаций нужен запас 4.
  const h = await start(t, { rateSubmitPerHour: 4 });
  let r = await h.getJson('/api/health', { headers: { Origin: 'https://allowed.example' } });
  assert.equal(r.response.headers.get('access-control-allow-origin'), 'https://allowed.example');
  r = await h.getJson('/api/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(r.response.headers.get('access-control-allow-origin'), null);

  r = await h.getJson('/api/geocode?city=voronezh&q=' + encodeURIComponent('Плехановская 42'));
  assert.equal(r.response.status, 200);
  assert.equal(r.body.suggestions[0].label, 'улица Плехановская, 42');
  r = await h.getJson('/api/geocode?city=voronezh&q=' + encodeURIComponent('test@example.com'));
  assert.equal(r.response.status, 400);

  r = await h.getJson('/api/records', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'X-Contributor-Id': 'contributor-c001' },
    body: JSON.stringify(validFuel),
  });
  assert.equal(r.response.status, 415);

  r = await h.getJson('/api/records', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Contributor-Id': 'contributor-c001' },
    body: JSON.stringify({ ...validFuel, padding: 'x'.repeat(20000) }),
  });
  assert.equal(r.response.status, 413);

  r = await h.postJson('/api/records', { ...validFuel, address: 'улица Лимитная, 1' }, 'contributor-c001');
  assert.equal(r.response.status, 201);
  r = await h.postJson('/api/records', { ...validFuel, address: 'улица Лимитная, 2' }, 'contributor-c002');
  assert.equal(r.response.status, 201);
  r = await h.postJson('/api/records', { ...validFuel, address: 'улица Лимитная, 3' }, 'contributor-c003');
  assert.equal(r.response.status, 429);
  assert.equal(r.body.error.code, 'RATE_LIMITED');
  assert.ok(r.response.headers.get('retry-after'));
});

test('анализ ЖКХ: площадь, комнаты, разбивка и число записей', async (t) => {
  const h = await start(t);
  const address = 'улица Анализ, 7';
  const base = { ...validUtilities, address, areaM2: 62.4, rooms: 3, residents: 3 };
  const lines = [
    ['utilities_total', 6000, 62.4],
    ['heating', 2400, 1.2],
    ['hot_water', 700, 5],
    ['cold_water', 300, 8],
    ['electricity', 900, 200],
  ];
  for (const contributor of ['contributor-f001', 'contributor-f002', 'contributor-f003']) {
    for (const [subtype, amount, quantity] of lines) {
      const r = await h.postJson('/api/records', { ...base, subtype, amount, quantity }, contributor);
      assert.equal(r.response.status, 201, `${subtype} ${contributor}`);
    }
  }
  const r = await h.getJson(
    '/api/records?city=voronezh&category=utilities&q=' + encodeURIComponent(address),
  );
  assert.equal(r.response.status, 200);
  assert.equal(r.body.records.length, 5);
  const total = r.body.records.find((record) => record.subtype === 'utilities_total');
  assert.equal(total.areaM2, 62.4);
  assert.equal(total.rooms, 3);
  assert.equal(total.residents, 3);
  assert.equal(total.receiptCount, 3);
  assert.equal(total.receiptSum, 18000);
  assert.equal(total.confirmations, 3);
  assert.equal(total.restricted, false);
  assert.equal(total.kind, 'receipts');
  const heating = r.body.records.find((record) => record.subtype === 'heating');
  assert.equal(heating.areaM2, 62.4);
  assert.equal(heating.rooms, 3);
  assert.equal(heating.residents, 3);
  assert.equal(heating.receiptCount, 3);
  assert.equal(heating.amount, 2400);
});

test('сумма квитанций скрыта, пока записей меньше порога подтверждений', async (t) => {
  const h = await start(t);
  const r = await h.postJson(
    '/api/records',
    { ...validUtilities, address: 'улица Скрытая, 5', amount: 7000, quantity: 50, areaM2: 50, rooms: 2, residents: 3 },
    'contributor-g001',
  );
  assert.equal(r.response.status, 201);
  const list = await h.getJson(
    '/api/records?city=voronezh&category=utilities&q=' + encodeURIComponent('улица Скрытая, 5'),
  );
  assert.equal(list.response.status, 200);
  const total = list.body.records.find((record) => record.subtype === 'utilities_total');
  assert.equal(total.restricted, true);
  assert.equal(total.amount, null);
  assert.equal(total.receiptSum, null);
  assert.equal(total.areaM2, null);
  assert.equal(total.rooms, null);
  assert.equal(total.residents, null);
  assert.equal(total.receiptCount, 1);
  assert.equal(total.needed, 2);
});

test('экстремальные и ошибочные значения не попадают на карту', async (t) => {
  const h = await start(t);
  const address = 'улица Чрезмерная, 11';
  const cases = [
    [{ amount: 50000001 }, 'INVALID_AMOUNT'],
    [{ amount: 500000, quantity: 54 }, 'OUT_OF_RANGE'],
    [{ quantity: 10000 }, 'INVALID_QUANTITY'],
    [{ areaM2: 600 }, 'INVALID_AREA'],
    [{ rooms: 30 }, 'INVALID_ROOMS'],
    [{ residents: 50 }, 'INVALID_RESIDENTS'],
    [{ address: 'улица Чрезмерная, 11, кв. 5' }, 'PII_IN_ADDRESS', 422],
    [{ date: '2020-01-01' }, 'TOO_OLD'],
  ];
  for (const [patch, code, status = 400] of cases) {
    const r = await h.postJson(
      '/api/records',
      { ...validUtilities, address, ...patch },
      'contributor-h001',
    );
    assert.equal(r.response.status, status, JSON.stringify(patch));
    assert.equal(r.body.error.code, code, JSON.stringify(patch));
  }
  const list = await h.getJson(
    '/api/records?city=voronezh&category=utilities&q=' + encodeURIComponent(address),
  );
  assert.equal(list.body.records.length, 0);
});
