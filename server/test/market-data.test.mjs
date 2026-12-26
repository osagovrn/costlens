import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEMO_GROUPS } from '../demo-data.mjs';

const root = new URL('../../', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('shared/catalog.json', root), 'utf8'));
const market = JSON.parse(readFileSync(new URL('shared/market-prices.json', root), 'utf8'));

test('рыночный снимок: все 28 городов, топливо и квартиры за м², источники с датами и ссылками', () => {
  assert.equal(catalog.cities.length, 28);
  for (const city of catalog.cities) {
    assert.ok(market.fuel[city.id]?.ai95, `нет АИ-95 для ${city.id}`);
    assert.ok(market.apartments[city.id], `нет цены квартиры за м² для ${city.id}`);
    for (const record of [market.fuel[city.id].ai95, market.apartments[city.id]]) {
      assert.ok(Number.isFinite(record.value) && record.value > 0, `некорректная цена ${city.id}`);
      assert.ok(/^[A-Z]{3}$/.test(record.currency), `некорректная валюта ${city.id}`);
      assert.ok(record.sourceId in market.sources, `неизвестный источник ${record.sourceId}`);
      assert.ok(['city', 'region', 'country', 'cityCentre'].includes(record.scope), `scope ${record.scope}`);
    }
  }

  for (const [id, source] of Object.entries(market.sources)) {
    assert.ok(source.name && source.url.startsWith('https://'), `источник ${id} без ссылки`);
    assert.match(source.date, /^\d{4}-\d{2}-\d{2}$/, `источник ${id} без даты`);
    assert.ok(source.note.length > 10, `источник ${id} без описания`);
  }

  for (const id of ['moscow', 'voronezh', 'saint_petersburg']) {
    for (const subtype of ['ai92', 'ai95', 'ai98', 'diesel']) {
      assert.ok(market.fuel[id][subtype], `нет ${subtype} для ${id}`);
    }
  }
  assert.equal(market.fuel.voronezh.ai95.scope, 'region');
  assert.equal(market.fuel.zurich.ai95.scope, 'country');
  assert.equal(market.fuel.seoul.ai95.currency, 'KRW');
  assert.equal(market.apartments.moscow.currency, 'RUB');
  assert.equal(market.apartments.berlin.currency, 'USD');
});

test('демо-набор: продукты скрыты, ЖКХ/аренда остаются примерами, топливо и квартиры — с источником', () => {
  assert.ok(!DEMO_GROUPS.some((group) => group.subtype === 'groceries' || group.subtype === 'pharmacy'));
  const marketGroups = DEMO_GROUPS.filter((group) => group.source);
  assert.equal(marketGroups.length, 28 + 3 * 4 + 25);
  assert.ok(DEMO_GROUPS.filter((group) => group.subtype === 'utilities_total').every((group) => !group.source));
  assert.ok(DEMO_GROUPS.filter((group) => group.subtype === 'rent_1').every((group) => !group.source));
  for (const group of marketGroups) {
    const spec = catalog.subtypes[group.subtype];
    assert.ok(spec, `неизвестный подтип ${group.subtype}`);
    assert.ok(group.price >= spec.range[0] && group.price <= spec.range[1], `цена ${group.cityId}/${group.subtype} вне диапазона`);
    assert.equal(group.quantities[0], 1);
    assert.ok(group.source.name && group.source.url && group.source.date && group.source.scope);
    assert.equal(group.confirmations, 1);
    assert.match(group.observedOn, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.equal(marketGroups.filter((group) => group.subtype === 'apartment_m2').length, 28);
  assert.equal(marketGroups.filter((group) => group.subtype !== 'apartment_m2').length, 37);
});
