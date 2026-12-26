import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMO_GROUPS } from '../demo-data.mjs';

const root = new URL('../../', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('shared/catalog.json', root), 'utf8'));
const market = JSON.parse(readFileSync(new URL('shared/market-prices.json', root), 'utf8'));
const cityById = new Map(catalog.cities.map((city) => [city.id, city]));

function distanceKm(a, b) {
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(s));
}

test('каталог: 10 российских городов, всего 35 городов', () => {
  assert.equal(catalog.cities.length, 35);
  assert.equal(catalog.cities.filter((city) => city.countryId === 'ru').length, 10);
  for (const id of ['yekaterinburg', 'kazan', 'novosibirsk', 'krasnodar', 'perm', 'nizhny_novgorod', 'kaliningrad']) {
    assert.ok(cityById.has(id), `нет города ${id}`);
  }
});

test('снимок: ЖКХ по 10 городам на реальных домах, АИ-95 на 8 конкретных АЗС, все источники с датами', () => {
  const utilities = Object.entries(market.utilities);
  assert.equal(utilities.length, 10);
  for (const [cityId, record] of utilities) {
    const city = cityById.get(cityId);
    assert.ok(city, `неизвестный город ${cityId}`);
    assert.ok(city.countryId === 'ru', `ЖКХ должен быть по России: ${cityId}`);
    assert.ok(record.building && record.building.address.length > 5, `нет дома для ${cityId}`);
    assert.ok(record.building.osm, `нет OSM id дома ${cityId}`);
    const d = distanceKm(city.center, record.building);
    assert.ok(d <= city.radiusKm, `дом ${cityId} вне радиуса города: ${d.toFixed(1)} км`);
    assert.ok(Number.isFinite(record.value) && record.value > 0);
    assert.equal(record.currency, 'USD');
    assert.equal(record.areaM2, 85);
    assert.equal(record.scope, 'city');
    assert.ok(record.sourceId in market.sources);
  }

  const stations = market.fuelStations;
  assert.equal(stations.length, 8);
  assert.equal(new Set(stations.map((station) => station.id)).size, stations.length);
  for (const station of stations) {
    const city = cityById.get(station.cityId);
    assert.ok(city, `неизвестный город станции ${station.cityId}`);
    assert.equal(station.subtype, 'ai95');
    assert.equal(station.currency, 'RUB');
    assert.equal(station.scope, 'station');
    assert.ok(station.value > 50 && station.value < 120, `подозрительная цена ${station.value}`);
    assert.ok(station.lat && station.lng, `нет координат станции ${station.id}`);
    const d = distanceKm(city.center, station);
    assert.ok(d <= city.radiusKm, `АЗС ${station.id} вне радиуса города: ${d.toFixed(1)} км`);
    assert.ok(station.osm, `нет OSM id станции ${station.id}`);
    assert.ok(station.address.includes('г. '), `адрес станции ${station.id} без города`);
    assert.ok(station.sourceId in market.sources);
  }
  for (const [id, source] of Object.entries(market.sources)) {
    assert.ok(source.name && source.url.startsWith('https://'), `источник ${id} без ссылки`);
    assert.match(source.date, /^\d{4}-\d{2}-\d{2}$/, `источник ${id} без даты`);
    assert.ok(source.note.length > 10, `источник ${id} без описания`);
  }
});

test('демо-набор: только ЖКХ и бензин, всё с источником, без вымышленных чеков', () => {
  assert.equal(DEMO_GROUPS.length, 18);
  assert.ok(DEMO_GROUPS.every((group) => group.source?.name && group.source?.url && group.source?.date && group.source?.scope));
  assert.ok(DEMO_GROUPS.every((group) => group.confirmations === 1));
  assert.ok(DEMO_GROUPS.every((group) => group.subtype === 'utilities_total' || group.subtype === 'ai95'));
  assert.ok(!DEMO_GROUPS.some((group) => ['groceries', 'rent_1', 'apartment_m2'].includes(group.subtype)));
  for (const group of DEMO_GROUPS) {
    const spec = catalog.subtypes[group.subtype];
    assert.ok(group.price >= spec.range[0] && group.price <= spec.range[1], `цена ${group.cityId}/${group.subtype} вне диапазона`);
    assert.match(group.observedOn, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.equal(DEMO_GROUPS.filter((group) => group.subtype === 'utilities_total').length, 10);
  assert.equal(DEMO_GROUPS.filter((group) => group.subtype === 'ai95').length, 8);
});
