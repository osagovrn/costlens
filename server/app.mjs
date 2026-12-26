import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { catalog, citiesById, subtypes } from './catalog.mjs';
import { validateObservation, validateReport } from './validation.mjs';

const JSON_LIMIT = 16 * 1024;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.gz': 'application/gzip',
};

class HttpError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function makeLimiter() {
  const buckets = new Map();
  return {
    hit(key, limit, windowMs, now = Date.now()) {
      const stamp = now;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = [];
        buckets.set(key, bucket);
      }
      while (bucket.length && bucket[0] <= stamp - windowMs) bucket.shift();
      if (bucket.length >= limit) {
        return { allowed: false, retryAfter: Math.max(1, Math.ceil((bucket[0] + windowMs - stamp) / 1000)) };
      }
      bucket.push(stamp);
      if (buckets.size > 5000) {
        for (const [k, v] of buckets) {
          if (!v.length || v[v.length - 1] <= stamp - windowMs) buckets.delete(k);
        }
      }
      return { allowed: true };
    },
  };
}

function readJson(req, limit = JSON_LIMIT) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!type.startsWith('application/json')) {
      reject(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE'));
      req.resume();
      return;
    }
    const chunks = [];
    let size = 0;
    let done = false;
    const fail = (error) => {
      if (done) return;
      done = true;
      reject(error);
    };
    req.on('data', (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        fail(new HttpError(413, 'PAYLOAD_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? JSON.parse(raw) : null;
        resolve(parsed);
      } catch {
        reject(new HttpError(400, 'INVALID_JSON'));
      }
    });
    req.on('error', (error) => fail(error));
    req.on('aborted', () => fail(new HttpError(400, 'REQUEST_ABORTED')));
  });
}

function sendJson(res, status, payload, headers = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

function clientIp(req, trustProxy) {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function getContributor(req) {
  const id = req.headers['x-contributor-id'];
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(id)) {
    throw new HttpError(400, 'CONTRIBUTOR_ID_REQUIRED');
  }
  return id;
}

function distanceKm(a, b) {
  const rad = (value) => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(s));
}

function nearestSupportedCity(lat, lng) {
  let best = null;
  for (const city of catalog.cities) {
    const distance = distanceKm({ lat, lng }, city.center);
    if (!best || distance < best.distanceKm) {
      best = { city, country: catalog.countries.find((item) => item.id === city.countryId), distanceKm: distance };
    }
  }
  return { ...best, distanceKm: Math.round(best.distanceKm) };
}

function securityHeaders(isHtml = false) {
  const base = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
  if (isHtml) {
    base['Content-Security-Policy'] = [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://tile.openstreetmap.org",
      "font-src 'self' data:",
      "connect-src 'self' https: http://127.0.0.1:* http://localhost:*",
      "worker-src 'self' blob:",
      "frame-src 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ');
  }
  return base;
}

/**
 * Создаёт HTTP-приложение. Все внешние зависимости (БД, курсы, геокодер)
 * внедряются, чтобы API можно было тестировать без сети.
 */
export function createApp(deps) {
  const { repo, rates, geocoder, config } = deps;
  const logger = deps.logger ?? ((line) => console.log(line));
  const limiter = makeLimiter();
  const staticDir = config.staticDir ? path.resolve(config.staticDir) : null;
  const allowedOrigins = new Set(config.allowedOrigins ?? []);
  const ipSalt = config.ipSalt ?? 'costlens-rate-limit';
  const tileCache = new Map();
  const tileInflight = new Map();

  async function fetchTile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    const cached = tileCache.get(key);
    if (cached) {
      tileCache.delete(key);
      tileCache.set(key, cached);
      return cached;
    }
    if (tileInflight.has(key)) return tileInflight.get(key);
    const pending = (async () => {
      // Основной источник — светлые тайлы CARTO с CDN; при ошибке — OSM.
      // Один и тот же слот кэша, поэтому клиент не видит разницы.
      const sub = 'abcd'[(x + y) % 4];
      const sources = [
        `https://${sub}.basemaps.cartocdn.com/light_all/${z}/${x}/${y}.png`,
        `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
      ];
      for (const source of sources) {
        try {
          const upstream = await fetch(source, {
            headers: {
              'User-Agent': 'CostLens/1.0 (+https://github.com/osagovrn/costlens)',
              Accept: 'image/png,image/*;q=0.8',
            },
            signal: AbortSignal.timeout(9000),
          });
          if (!upstream.ok) throw new Error(`tile HTTP ${upstream.status}`);
          const type = upstream.headers.get('content-type') || 'image/png';
          if (!type.startsWith('image/')) throw new Error('tile is not an image');
          const buffer = Buffer.from(await upstream.arrayBuffer());
          if (!buffer.length || buffer.length > 1_000_000) throw new Error('bad tile size');
          const tile = { buffer, type };
          tileCache.set(key, tile);
          while (tileCache.size > 1500) tileCache.delete(tileCache.keys().next().value);
          return tile;
        } catch {
          // пробуем следующий источник; после последнего — 502 ниже
        }
      }
      throw new HttpError(502, 'TILE_UNAVAILABLE');
    })().finally(() => tileInflight.delete(key));
    tileInflight.set(key, pending);
    return pending;
  }

  function applyCors(req, res) {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Contributor-Id, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
  }

  function limit(req, res, name, limitCount, windowMs) {
    const ipHash = createHash('sha256').update(`${ipSalt}:${clientIp(req, config.trustProxy)}`).digest('hex');
    const result = limiter.hit(`${name}:${ipHash}`, limitCount, windowMs);
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfter));
      throw new HttpError(429, 'RATE_LIMITED', { retryAfter: result.retryAfter });
    }
  }

  async function serveStatic(req, res, pathname) {
    if (!staticDir || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    if (decoded.includes('\0')) return false;
    const relative = decoded.replace(/^\/+/, '');
    let file = path.resolve(staticDir, relative);
    if (file !== staticDir && !file.startsWith(staticDir + path.sep)) return false;
    let exists = existsSync(file) && statSync(file).isFile();
    if (!exists) {
      if (path.extname(relative)) return false;
      file = path.join(staticDir, 'index.html');
      exists = existsSync(file);
    }
    if (!exists) return false;
    const ext = path.extname(file).toLowerCase();
    const isHtml = ext === '.html';
    const isHashed = /[\\/]assets[\\/].*-[A-Za-z0-9_-]{8,}\./.test(file);
    const headers = {
      ...securityHeaders(isHtml),
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': statSync(file).size,
      'Cache-Control': isHashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
    return true;
  }

  const server = http.createServer(async (req, res) => {
    const started = Date.now();
    let pathname = '/';
    let statusForLog = 500;
    try {
      const url = new URL(req.url ?? '/', 'http://costlens.local');
      pathname = url.pathname;
      applyCors(req, res);
      for (const [name, value] of Object.entries(securityHeaders(false))) res.setHeader(name, value);

      if (req.method === 'OPTIONS') {
        statusForLog = 204;
        res.writeHead(204);
        res.end();
        return;
      }

      if (!pathname.startsWith('/api/')) {
        if (await serveStatic(req, res, pathname)) {
          statusForLog = 200;
          return;
        }
        if (pathname === '/favicon.ico') {
          statusForLog = 204;
          res.writeHead(204);
          res.end();
          return;
        }
        throw new HttpError(404, 'NOT_FOUND');
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        limit(req, res, 'read', config.rateReadPerMin ?? 240, 60_000);
        statusForLog = 200;
        sendJson(res, 200, {
          ok: true,
          name: 'costlens',
          version: '1.0.0',
          time: new Date().toISOString(),
          counts: repo.stats(),
        });
        return;
      }

      const tileMatch = /^\/api\/tiles\/(\d{1,2})\/(\d+)\/(\d+)\.png$/.exec(pathname);
      if (req.method === 'GET' && tileMatch) {
        limit(req, res, 'tile', config.rateTilesPerMin ?? 1200, 60_000);
        const z = Number(tileMatch[1]);
        const x = Number(tileMatch[2]);
        const y = Number(tileMatch[3]);
        const max = 2 ** z;
        if (z < 3 || z > 19 || x < 0 || y < 0 || x >= max || y >= max) {
          throw new HttpError(400, 'INVALID_TILE');
        }
        const tile = await fetchTile(z, x, y);
        res.writeHead(200, {
          'Content-Type': tile.type,
          'Content-Length': tile.buffer.length,
          'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400',
        });
        res.end(tile.buffer);
        statusForLog = 200;
        return;
      }

      if (req.method === 'GET' && pathname === '/api/records') {
        limit(req, res, 'read', config.rateReadPerMin ?? 240, 60_000);
        const cityId = url.searchParams.get('city') || undefined;
        const category = url.searchParams.get('category') || undefined;
        const subtype = url.searchParams.get('subtype') || undefined;
        const q = url.searchParams.get('q') || undefined;
        if (cityId && !citiesById.has(cityId)) throw new HttpError(400, 'INVALID_CITY');
        if (category && !catalog.categories.some((item) => item.id === category)) {
          throw new HttpError(400, 'INVALID_CATEGORY');
        }
        if (subtype && !Object.hasOwn(subtypes, subtype)) throw new HttpError(400, 'INVALID_SUBTYPE');
        if (q && q.length > 120) throw new HttpError(400, 'QUERY_TOO_LONG');
        const records = repo.listGroups({ cityId, category, subtype, q });
        statusForLog = 200;
        sendJson(res, 200, {
          records,
          meta: {
            count: records.length,
            hasDemo: records.some((record) => record.demo),
            generatedAt: new Date().toISOString(),
          },
        });
        return;
      }

      const recordMatch = /^\/api\/records\/(g_[a-f0-9]{24})$/.exec(pathname);
      if (req.method === 'GET' && recordMatch) {
        limit(req, res, 'read', config.rateReadPerMin ?? 240, 60_000);
        const record = repo.getGroup(recordMatch[1]);
        if (!record) throw new HttpError(404, 'NOT_FOUND');
        statusForLog = 200;
        sendJson(res, 200, { record });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/records') {
        limit(req, res, 'submit', config.rateSubmitPerHour ?? 12, 3_600_000);
        const contributorId = getContributor(req);
        const body = await readJson(req);
        const checked = validateObservation(body, { today: config.today?.() });
        if (!checked.ok) {
          throw new HttpError(checked.code === 'PII_IN_ADDRESS' ? 422 : 400, checked.code, {
            field: checked.field,
          });
        }
        const result = repo.addObservation(checked.value, contributorId);
        if (!result.ok) throw new HttpError(409, 'DUPLICATE');
        const group = repo.getGroup(result.recordId);
        statusForLog = 201;
        sendJson(res, 201, { ok: true, recordId: result.recordId, record: group });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/rates') {
        limit(req, res, 'read', config.rateReadPerMin ?? 240, 60_000);
        const payload = await rates.get();
        statusForLog = 200;
        sendJson(res, 200, payload, { 'Cache-Control': 'public, max-age=300' });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/locate') {
        limit(req, res, 'geocode', config.rateGeocodePerMin ?? 30, 60_000);
        const lat = Number(url.searchParams.get('lat'));
        const lng = Number(url.searchParams.get('lng'));
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          lat < -90 ||
          lat > 90 ||
          lng < -180 ||
          lng > 180
        ) {
          throw new HttpError(400, 'INVALID_COORDS');
        }
        const nearest = nearestSupportedCity(lat, lng);
        const nearestPayload = {
          countryId: nearest.country.id,
          cityId: nearest.city.id,
          distanceKm: nearest.distanceKm,
        };
        if (nearest.distanceKm <= 250) {
          statusForLog = 200;
          sendJson(res, 200, { supported: true, exact: true, source: 'nearest', ...nearestPayload });
          return;
        }
        let reverse = null;
        if (typeof geocoder.reverse === 'function') reverse = await geocoder.reverse(lat, lng);
        if (reverse?.ok && reverse.countryCode) {
          const country = catalog.countries.find((item) => item.code === reverse.countryCode);
          if (country) {
            const candidates = catalog.cities.filter((city) => city.countryId === country.id);
            let best = candidates[0];
            let bestDistance = Number.POSITIVE_INFINITY;
            for (const city of candidates) {
              const d = distanceKm({ lat, lng }, city.center);
              if (d < bestDistance) {
                best = city;
                bestDistance = d;
              }
            }
            statusForLog = 200;
            sendJson(res, 200, {
              supported: true,
              exact: Math.round(bestDistance) <= 150,
              source: 'reverse',
              countryId: country.id,
              cityId: best.id,
              distanceKm: Math.round(bestDistance),
              detectedLocality: reverse.locality,
              detectedCountry: reverse.countryName,
            });
            return;
          }
          statusForLog = 200;
          sendJson(res, 200, {
            supported: false,
            countryCode: reverse.countryCode,
            detectedLocale: reverse.locality,
            nearest: nearestPayload,
          });
          return;
        }
        statusForLog = 200;
        sendJson(res, 200, {
          supported: nearest.distanceKm <= 700,
          exact: false,
          source: 'nearest',
          ...nearestPayload,
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/geocode') {
        limit(req, res, 'geocode', config.rateGeocodePerMin ?? 30, 60_000);
        const q = url.searchParams.get('q') ?? '';
        const city = url.searchParams.get('city') || undefined;
        const result = await geocoder.search(q, city);
        if (!result.ok) {
          if (result.code === 'GEOCODER_UNAVAILABLE') throw new HttpError(502, result.code);
          throw new HttpError(400, result.code);
        }
        statusForLog = 200;
        sendJson(res, 200, { suggestions: result.suggestions });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/reports') {
        limit(req, res, 'report', config.rateReportPerHour ?? 20, 3_600_000);
        const contributorId = getContributor(req);
        const body = await readJson(req);
        const checked = validateReport(body);
        if (!checked.ok) {
          throw new HttpError(checked.code === 'PII_IN_COMMENT' ? 422 : 400, checked.code, {
            field: checked.field,
          });
        }
        const result = repo.addReport(checked.value, contributorId);
        if (!result.ok) throw new HttpError(404, 'NOT_FOUND');
        statusForLog = 201;
        sendJson(res, 201, result);
        return;
      }

      if (pathname.startsWith('/api/admin/')) {
        if (!config.adminToken) throw new HttpError(503, 'ADMIN_DISABLED');
        const auth = String(req.headers.authorization ?? '');
        const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!safeEqual(token, config.adminToken)) throw new HttpError(401, 'UNAUTHORIZED');
        if (req.method === 'GET' && pathname === '/api/admin/reports') {
          statusForLog = 200;
          sendJson(res, 200, { reports: repo.listReports() });
          return;
        }
        const adminMatch = /^\/api\/admin\/groups\/(g_[a-f0-9]{24})\/(hide|restore)$/.exec(pathname);
        if (req.method === 'POST' && adminMatch) {
          const result = repo.setHidden(adminMatch[1], adminMatch[2] === 'hide');
          if (!result.ok) throw new HttpError(404, 'NOT_FOUND');
          statusForLog = 200;
          sendJson(res, 200, result);
          return;
        }
      }

      throw new HttpError(404, 'NOT_FOUND');
    } catch (error) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const isHttp = error instanceof HttpError;
      const code = isHttp ? error.code : 'INTERNAL_ERROR';
      const status = isHttp ? error.status : 500;
      const headers = {};
      if (status === 413) headers.Connection = 'close';
      if (isHttp && Object.keys(error.extra).length) {
        headers['X-CostLens-Error-Extra'] = 'redacted';
      }
      statusForLog = status;
      sendJson(res, status, { error: { code, ...(isHttp ? error.extra : {}) } }, headers);
      if (!isHttp) logger(`[error] ${req.method} ${pathname} ${error?.message ?? 'unknown'}`);
    } finally {
      logger(`${req.method} ${pathname} ${statusForLog} ${Date.now() - started}ms`);
    }
  });

  return { server, limiter };
}
