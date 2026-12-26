#!/usr/bin/env node
import { loadConfig } from './config.mjs';
import { openDatabase, createRepository } from './repo.mjs';
import { createRatesService } from './rates.mjs';
import { createGeocoder } from './geocode.mjs';
import { createApp } from './app.mjs';
import { DEMO_GROUPS } from './demo-data.mjs';
import { dateInMoscow } from './validation.mjs';

function main() {
  const config = loadConfig(process.env);
  const db = openDatabase(config.dbPath);
  const repo = createRepository(db, {
    hmacSecret: config.hmacSecret,
    nowIso: () => new Date().toISOString(),
  });
  if (config.seedDemo) {
    const result = repo.seedDemo(DEMO_GROUPS, dateInMoscow());
    if (result.seeded) console.log(`[seed] demo observations: ${result.rows}`);
  }
  const rates = createRatesService();
  const geocoder = createGeocoder();
  const { server } = createApp({ config, repo, rates, geocoder });

  server.listen(config.port, config.host, () => {
    console.log(`CostLens API: http://${config.host}:${config.port}/api/health`);
    if (!config.production) console.log('[info] dev mode; set NODE_ENV=production with real secrets for deploy');
    if (!config.adminToken) console.log('[info] ADMIN_TOKEN не задан — админ-маршруты отключены');
    rates.get().catch(() => {});
  });

  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    server.close(() => {
      try {
        db.close();
      } catch {
        // already closed
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.on('error', (error) => {
    console.error(`[fatal] ${error.message}`);
    process.exit(1);
  });
}

try {
  main();
} catch (error) {
  console.error(`[fatal] ${error.message}`);
  process.exit(1);
}
