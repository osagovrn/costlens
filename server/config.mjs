import path from 'node:path';
import { ROOT } from './catalog.mjs';

const DEV_SECRET = 'costlens-local-development-secret-change-me';

function numberFrom(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  if (production && (!env.HMAC_SECRET || env.HMAC_SECRET.length < 32)) {
    throw new Error('В production нужен HMAC_SECRET длиной не менее 32 символов');
  }
  const origins = env.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean)
    : [
        'http://127.0.0.1:5173',
        'http://localhost:5173',
        'http://127.0.0.1:4173',
        'http://localhost:4173',
        'http://127.0.0.1:8787',
        'http://localhost:8787',
        'https://osagovrn.github.io',
      ];
  return {
    production,
    host: env.HOST || '127.0.0.1',
    port: numberFrom(env.PORT, 8787),
    dbPath: env.DB_PATH || (production ? '/data/costlens.sqlite' : path.join(ROOT, 'data', 'costlens.sqlite')),
    staticDir: env.STATIC_DIR || path.join(ROOT, 'dist'),
    adminToken: env.ADMIN_TOKEN || '',
    hmacSecret: env.HMAC_SECRET || DEV_SECRET,
    allowedOrigins: origins,
    trustProxy: env.TRUST_PROXY === '1',
    seedDemo: env.SEED_DEMO !== '0',
    ipSalt: env.IP_SALT || 'costlens-ip-limit-salt',
    rateReadPerMin: numberFrom(env.RATE_READ_PER_MIN, 240),
    rateSubmitPerHour: numberFrom(env.RATE_SUBMIT_PER_HOUR, 12),
    rateReportPerHour: numberFrom(env.RATE_REPORT_PER_HOUR, 20),
    rateGeocodePerMin: numberFrom(env.RATE_GEOCODE_PER_MIN, 30),
  };
}
