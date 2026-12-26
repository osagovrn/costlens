import { fallbackRates } from './catalog.mjs';
import { parseCbrXml, RATES_URL } from '../scripts/update-rates.mjs';

const SIX_HOURS = 6 * 60 * 60 * 1000;
const MAX_STALE_MS = 48 * 60 * 60 * 1000;

export function createRatesService(options = {}) {
  const fetcher = options.fetcher ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const fallback = options.fallback ?? fallbackRates;
  const ttlMs = options.ttlMs ?? SIX_HOURS;
  let cache = null;
  let lastAttempt = 0;
  let inflight = null;

  async function refresh() {
    if (inflight) return inflight;
    lastAttempt = now();
    inflight = (async () => {
      try {
        const response = await fetcher(RATES_URL, {
          headers: { 'User-Agent': 'CostLens/1.0 (+https://github.com/osagovrn/costlens)' },
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error(`CBR HTTP ${response.status}`);
        const xml = new TextDecoder('windows-1251').decode(await response.arrayBuffer());
        const live = parseCbrXml(xml);
        cache = {
          ...live,
          fetchedAt: new Date(now()).toISOString(),
          stale: false,
          live: true,
        };
        return cache;
      } catch (error) {
        const stamp = Date.parse(fallback.fetchedAt || '');
        const isStale = !Number.isFinite(stamp) || now() - stamp > MAX_STALE_MS;
        return {
          ...fallback,
          stale: isStale,
          live: false,
        };
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  return {
    async get({ force = false } = {}) {
      const stamp = cache ? Date.parse(cache.fetchedAt) : NaN;
      const fresh = cache && Number.isFinite(stamp) && now() - stamp < ttlMs;
      if (fresh && !force) return cache;
      if (!force && now() - lastAttempt < 60_000) {
        if (cache) return cache;
        const stampF = Date.parse(fallback.fetchedAt || '');
        return {
          ...fallback,
          stale: !Number.isFinite(stampF) || now() - stampF > MAX_STALE_MS,
          live: false,
        };
      }
      return refresh();
    },
  };
}
