import { catalog, citiesById } from './catalog.mjs';
import { findPii } from './validation.mjs';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const DAY = 24 * 60 * 60 * 1000;
const SUPPORTED_COUNTRY_CODES = catalog.countries.map((country) => country.code.toLowerCase()).join(',');
const CITY_SEARCH = {
  moscow: 'Moscow',
  voronezh: 'Voronezh',
  saint_petersburg: 'Saint Petersburg',
  new_york: 'New York',
  los_angeles: 'Los Angeles',
  chicago: 'Chicago',
  london: 'London',
  toronto: 'Toronto',
  vancouver: 'Vancouver',
  berlin: 'Berlin',
  munich: 'Munich',
  paris: 'Paris',
  madrid: 'Madrid',
  rome: 'Rome',
  zurich: 'Zurich',
  sao_paulo: 'Sao Paulo',
  rio_de_janeiro: 'Rio de Janeiro',
  beijing: 'Beijing',
  shanghai: 'Shanghai',
  tokyo: 'Tokyo',
  seoul: 'Seoul',
  delhi: 'Delhi',
  mumbai: 'Mumbai',
  istanbul: 'Istanbul',
  jakarta: 'Jakarta',
  dubai: 'Dubai',
  riyadh: 'Riyadh',
  sydney: 'Sydney',
};

function distanceKm(a, b) {
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(s));
}

export function shortAddress(item) {
  const a = item.address ?? {};
  const road = a.road || a.pedestrian || a.footway || '';
  const house = a.house_number || '';
  if (road) return [road, house].filter(Boolean).join(', ');
  if (item.name) return item.name;
  return String(item.display_name ?? '').split(',').slice(0, 2).join(',').trim();
}

export function createGeocoder(options = {}) {
  const fetcher = options.fetcher ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const minIntervalMs = options.minIntervalMs ?? 1100;
  const cacheTtlMs = options.cacheTtlMs ?? DAY;
  const cache = new Map();
  let nextSlot = 0;

  function waitForSlot() {
    const slot = Math.max(now(), nextSlot);
    nextSlot = slot + minIntervalMs;
    const wait = slot - now();
    return wait > 0 ? new Promise((resolve) => setTimeout(resolve, wait)) : Promise.resolve();
  }

  return {
    async search(rawQuery, cityId) {
      const query = String(rawQuery ?? '').replace(/\s+/g, ' ').trim();
      if (query.length < 3 || query.length > 120) {
        return { ok: false, code: 'INVALID_QUERY' };
      }
      if (findPii(query).length) return { ok: false, code: 'PII_IN_QUERY' };
      const city = cityId ? citiesById.get(cityId) : null;
      if (cityId && !city) return { ok: false, code: 'INVALID_CITY' };
      const cacheKey = `${cityId ?? ''}:${query.toLocaleLowerCase('ru-RU')}`;
      const hit = cache.get(cacheKey);
      if (hit && now() - hit.at < cacheTtlMs) return { ok: true, suggestions: hit.value };

      await waitForSlot();
      const params = new URLSearchParams({
        format: 'jsonv2',
        addressdetails: '1',
        limit: '5',
        countrycodes: SUPPORTED_COUNTRY_CODES,
        'accept-language': 'en',
        q: city ? `${CITY_SEARCH[city.id] ?? city.name}, ${query}` : query,
      });
      try {
        const response = await fetcher(`${NOMINATIM_URL}?${params}`, {
          headers: {
            'User-Agent': 'CostLens/1.0 (+https://github.com/osagovrn/costlens)',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
        const raw = await response.json();
        if (!Array.isArray(raw)) throw new Error('Nominatim: unexpected response');
        const suggestions = raw
          .map((item) => {
            const lat = Number(item.lat);
            const lng = Number(item.lon);
            return {
              label: shortAddress(item),
              fullLabel: String(item.display_name ?? '').slice(0, 240),
              lat,
              lng,
              kind: item.type || item.category || '',
            };
          })
          .filter(
            (item) =>
              Number.isFinite(item.lat) &&
              Number.isFinite(item.lng) &&
              (!city || distanceKm(item, city.center) <= city.radiusKm * 1.3),
          )
          .slice(0, 5);
        cache.set(cacheKey, { at: now(), value: suggestions });
        if (cache.size > 500) {
          const first = cache.keys().next().value;
          cache.delete(first);
        }
        return { ok: true, suggestions };
      } catch (error) {
        return { ok: false, code: 'GEOCODER_UNAVAILABLE', detail: error.message };
      }
    },
    async reverse(lat, lng) {
      if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return { ok: false, code: 'INVALID_COORDS' };
      }
      const cacheKey = `reverse:${lat.toFixed(4)}:${lng.toFixed(4)}`;
      const hit = cache.get(cacheKey);
      if (hit && now() - hit.at < cacheTtlMs) return { ok: true, ...hit.value };
      await waitForSlot();
      const params = new URLSearchParams({
        format: 'jsonv2',
        lat: String(lat),
        lon: String(lng),
        zoom: '10',
        addressdetails: '1',
        'accept-language': 'en',
      });
      try {
        const response = await fetcher(`${NOMINATIM_REVERSE_URL}?${params}`, {
          headers: {
            'User-Agent': 'CostLens/1.0 (+https://github.com/osagovrn/costlens)',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(12000),
        });
        if (!response.ok) throw new Error(`Nominatim HTTP ${response.status}`);
        const raw = await response.json();
        const a = raw.address ?? {};
        const value = {
          countryCode: a.country_code ? String(a.country_code).toUpperCase() : null,
          countryName: a.country ? String(a.country).slice(0, 120) : null,
          locality: String(a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? '').slice(0, 120) || null,
          displayName: String(raw.display_name ?? '').slice(0, 240),
        };
        cache.set(cacheKey, { at: now(), value });
        if (cache.size > 500) {
          const first = cache.keys().next().value;
          cache.delete(first);
        }
        return { ok: true, ...value };
      } catch (error) {
        return { ok: false, code: 'GEOCODER_UNAVAILABLE', detail: error.message };
      }
    },
  };
}
