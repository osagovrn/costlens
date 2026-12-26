import { readFileSync } from 'node:fs';
import { catalog, fallbackRates } from './catalog.mjs';

const market = JSON.parse(readFileSync(new URL('../shared/market-prices.json', import.meta.url), 'utf8'));

/**
 * Цены топлива и квартир за м² — снимок открытых источников из shared/market-prices.json.
 * Это НЕ пользовательские чеки: записи помечаются demo=1 (изоляция от пользовательских
 * групп и жалоб), но в API отдают source {name,url,date,scope} и kind='market'.
 *
 * Цены ЖКХ и аренды пока остаются примерами для показа интерфейса и подписаны
 * «Карта дорабатывается». Продукты скрыты из интерфейса и из этого набора.
 */
const PROFILES = {
  ru: { utilities: 118.5, rent: 48000 },
  us: { utilities: 1.9, rent: 2300 },
  gb: { utilities: 2.3, rent: 1900 },
  ca: { utilities: 1.8, rent: 2200 },
  de: { utilities: 2.9, rent: 1400 },
  fr: { utilities: 2.7, rent: 1300 },
  es: { utilities: 2.0, rent: 1100 },
  it: { utilities: 2.4, rent: 1200 },
  ch: { utilities: 3.5, rent: 2100 },
  br: { utilities: 12, rent: 3200 },
  cn: { utilities: 6.5, rent: 5500 },
  jp: { utilities: 260, rent: 120000 },
  kr: { utilities: 2200, rent: 900000 },
  in: { utilities: 95, rent: 35000 },
  tr: { utilities: 65, rent: 22000 },
  id: { utilities: 18000, rent: 6000000 },
  ae: { utilities: 14, rent: 6500 },
  sa: { utilities: 10, rent: 4800 },
  au: { utilities: 2.8, rent: 2500 },
};

const ADDRESSES = {
  moscow: ['улица Садовая-Кудринская, 14', 'Кутузовский проспект, 12'],
  voronezh: ['улица Кольцовская, 36', 'улица Фридриха Энгельса, 25'],
  saint_petersburg: ['Московский проспект, 73', 'Большой проспект П.С., 44'],
  new_york: ['Hudson Street, 80', 'Lexington Avenue, 210'],
  los_angeles: ['Wilshire Boulevard, 520', 'Abbot Kinney Boulevard, 110'],
  chicago: ['West Madison Street, 110', 'South Halsted Street, 90'],
  london: ['Oxford Street, 120', 'Baker Street, 64'],
  toronto: ['Yonge Street, 180', 'King Street East, 140'],
  vancouver: ['Robson Street, 65', 'Main Street, 190'],
  berlin: ['Schönhauser Allee, 80', 'Kantstraße, 35'],
  munich: ['Leopoldstraße, 70', 'Rosenheimer Straße, 40'],
  paris: ['Rue de Rivoli, 98', 'Rue Oberkampf, 55'],
  madrid: ['Gran Vía, 48', 'Paseo de la Castellana, 92'],
  rome: ['Via del Corso, 182', 'Viale Trastevere, 75'],
  zurich: ['Langstrasse, 55', 'Badenerstrasse, 120'],
  sao_paulo: ['Rua Oscar Freire, 220', 'Rua Augusta, 640'],
  rio_de_janeiro: ['Rua Visconde de Pirajá, 330', 'Rua das Laranjeiras, 90'],
  beijing: ['建国门外大街 6号', '西单北大街 30号'],
  shanghai: ['淮海中路 18号', '世纪大道 88号'],
  tokyo: ['新宿三丁目 18', '渋谷道玄坂 2'],
  seoul: ['테헤란로 152', '강남대로 396'],
  delhi: ['Karol Bagh, 18', 'Nehru Place, 40'],
  mumbai: ['Linking Road, 40', 'Andheri East, 75'],
  istanbul: ['Bağdat Caddesi, 120', 'Cumhuriyet Caddesi, 30'],
  jakarta: ['Jalan Thamrin, 18', 'Jalan Kemang Raya, 12'],
  dubai: ['Al Wasl Road, 45', 'Business Bay, 18'],
  riyadh: ['Olaya Street, 45', 'Tahlia Street, 21'],
  sydney: ['Pitt Street, 110', 'Bourke Street, 45'],
};

// Кругом от центра города: значки не перекрываются, постоянных подписей нет.
const OFFSETS = {
  utilities_total: [0, 0],
  ai95: [-0.026, 0.034],
  ai92: [0.026, 0.034],
  ai98: [0.0, -0.05],
  diesel: [0.0, 0.05],
  rent_1: [-0.026, -0.034],
  apartment_m2: [0.026, -0.034],
};

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function toRub(record) {
  const rate = fallbackRates.rates[record.currency];
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`No RUB rate for ${record.currency}`);
  }
  return round(record.value * rate, 2);
}

function sourceOf(record) {
  const source = market.sources[record.sourceId];
  if (!source) throw new Error(`Unknown market source: ${record.sourceId}`);
  return { name: source.name, url: source.url, date: source.date, scope: record.scope };
}

function buildPlaceholders() {
  const groups = [];
  for (const city of catalog.cities) {
    const country = catalog.countries.find((item) => item.id === city.countryId);
    const profile = PROFILES[country.id];
    const addresses = ADDRESSES[city.id];
    if (!country || !profile || !addresses) {
      throw new Error(`Placeholder profile is missing for ${city.id}`);
    }
    const rate = fallbackRates.rates[country.currency];
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`No RUB rate for ${country.currency}`);
    }
    for (const row of [
      { subtype: 'utilities_total', localPrice: profile.utilities, confirmations: 4, daysAgo: 6 },
      { subtype: 'rent_1', localPrice: profile.rent, confirmations: 1, daysAgo: 1 },
    ]) {
      const offset = OFFSETS[row.subtype];
      groups.push({
        cityId: city.id,
        subtype: row.subtype,
        address: addresses[row.subtype === 'utilities_total' ? 0 : 1],
        lat: round(city.center.lat + offset[0], 6),
        lng: round(city.center.lng + offset[1], 6),
        price: round(row.localPrice * rate, 2),
        quantities: row.subtype === 'utilities_total' ? [54, 54, 56, 50] : [1],
        confirmations: row.confirmations,
        daysAgo: row.daysAgo,
      });
    }
  }
  return groups;
}

function buildMarket() {
  const groups = [];
  for (const city of catalog.cities) {
    const center = city.center;
    const fuel = market.fuel[city.id] ?? {};
    for (const [subtype, record] of Object.entries(fuel)) {
      const offset = OFFSETS[subtype];
      if (!offset) throw new Error(`No marker offset for market subtype ${subtype}`);
      groups.push({
        cityId: city.id,
        subtype,
        address: 'Средняя цена по городу',
        lat: round(center.lat + offset[0], 6),
        lng: round(center.lng + offset[1], 6),
        price: toRub(record),
        quantities: [1],
        confirmations: 1,
        observedOn: market.sources[record.sourceId].date,
        source: sourceOf(record),
      });
    }
    const apartment = market.apartments[city.id];
    if (!apartment) throw new Error(`Apartment market price is missing for ${city.id}`);
    const offset = OFFSETS.apartment_m2;
    groups.push({
      cityId: city.id,
      subtype: 'apartment_m2',
      address: 'Средняя цена по городу, центр',
      lat: round(center.lat + offset[0], 6),
      lng: round(center.lng + offset[1], 6),
      price: toRub(apartment),
      quantities: [1],
      confirmations: 1,
      observedOn: market.sources[apartment.sourceId].date,
      source: sourceOf(apartment),
    });
  }
  return groups;
}

export function buildDemoGroups() {
  return [...buildPlaceholders(), ...buildMarket()];
}

export const DEMO_GROUPS = buildDemoGroups();
export const MARKET_PRICES = market;
