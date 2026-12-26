import { readFileSync } from 'node:fs';
import { catalog, fallbackRates } from './catalog.mjs';

const market = JSON.parse(readFileSync(new URL('../shared/market-prices.json', import.meta.url), 'utf8'));

/**
 * Только открытые данные, привязанные к реальным местам:
 *  - ЖКХ: средний счёт Numbeo для квартиры 85 м² по городу — значок на реальном жилом доме;
 *  - бензин АИ-95: цена конкретной АЗС MultiGO — значок на её координатах (OSM).
 * Вымышленных чеков, аренды, квартир за м² и продуктов в наборе больше нет.
 *
 * Строки остаются demo=1, чтобы не смешиваться с пользовательскими чеками
 * и подтверждениями; снаружи они отличаются source и kind='market'.
 */
function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function toRub(record) {
  const rate = fallbackRates.rates[record.currency];
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`No RUB rate for ${record.currency}`);
  }
  return record.value * rate;
}

function sourceOf(record) {
  const source = market.sources[record.sourceId];
  if (!source) throw new Error(`Unknown market source: ${record.sourceId}`);
  return { name: source.name, url: source.url, date: source.date, scope: record.scope };
}

export function buildDemoGroups() {
  const groups = [];
  for (const [cityId, record] of Object.entries(market.utilities ?? {})) {
    if (!catalog.cities.some((city) => city.id === cityId)) {
      throw new Error(`Unknown city in utilities: ${cityId}`);
    }
    const area = Number(record.areaM2);
    const bill = toRub(record);
    groups.push({
      cityId,
      subtype: 'utilities_total',
      address: record.building.address,
      lat: record.building.lat,
      lng: record.building.lng,
      price: round(bill / area, 2),
      quantities: [area],
      confirmations: 1,
      observedOn: market.sources[record.sourceId].date,
      source: sourceOf(record),
    });
  }

  for (const station of market.fuelStations ?? []) {
    if (!catalog.cities.some((city) => city.id === station.cityId)) {
      throw new Error(`Unknown city in fuelStations: ${station.cityId}`);
    }
    groups.push({
      cityId: station.cityId,
      subtype: station.subtype,
      address: `${station.name}, ${station.address}`,
      lat: station.lat,
      lng: station.lng,
      price: round(toRub(station), 2),
      quantities: [1],
      confirmations: 1,
      observedOn: market.sources[station.sourceId].date,
      source: sourceOf(station),
    });
  }

  return groups;
}

export const DEMO_GROUPS = buildDemoGroups();
export const MARKET_PRICES = market;
