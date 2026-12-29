import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { catalog, categoriesById, subtypes } from './catalog.mjs';
import { addressKey, round } from './validation.mjs';

const MIGRATION = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    city_id TEXT NOT NULL,
    address TEXT NOT NULL,
    address_key TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    category TEXT NOT NULL,
    subtype TEXT NOT NULL,
    amount REAL NOT NULL,
    quantity REAL NOT NULL,
    area_m2 REAL,
    rooms INTEGER,
    residents INTEGER,
    unit TEXT NOT NULL,
    observed_on TEXT NOT NULL,
    contributor_hash TEXT NOT NULL,
    fingerprint TEXT NOT NULL UNIQUE,
    demo INTEGER NOT NULL DEFAULT 0,
    source_name TEXT,
    source_url TEXT,
    source_date TEXT,
    source_scope TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_obs_group
    ON observations(city_id, address_key, subtype, demo);
  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    reporter_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(record_id, reporter_hash)
  );
  CREATE TABLE IF NOT EXISTS hidden_groups (
    record_id TEXT PRIMARY KEY,
    hidden_at TEXT NOT NULL,
    reason TEXT NOT NULL,
    auto INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(MIGRATION);
  // Мягкая миграция уже существующей базы: добавляем поля источника, если их нет.
  const columns = new Set(db.prepare('PRAGMA table_info(observations)').all().map((row) => row.name));
  for (const [name, type] of [
    ['source_name', 'TEXT'],
    ['source_url', 'TEXT'],
    ['source_date', 'TEXT'],
    ['source_scope', 'TEXT'],
    ['area_m2', 'REAL'],
    ['rooms', 'INTEGER'],
    ['residents', 'INTEGER'],
  ]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE observations ADD COLUMN ${name} ${type}`);
  }
  return db;
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isoDateMinusDays(today, days) {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - days));
  return date.toISOString().slice(0, 10);
}

function createRepository(db, options) {
  const hmacSecret = String(options.hmacSecret ?? '');
  if (hmacSecret.length < 16) throw new Error('HMAC secret must contain at least 16 characters');
  const nowIso = options.nowIso ?? (() => new Date().toISOString());
  const DAYS = 86_400_000;

  const stmtHidden = db.prepare('SELECT record_id FROM hidden_groups');
  const stmtAll = db.prepare('SELECT * FROM observations');
  const stmtInsert = db.prepare(`
    INSERT INTO observations
      (id, city_id, address, address_key, lat, lng, category, subtype,
       amount, quantity, area_m2, rooms, residents, unit, observed_on, contributor_hash, fingerprint, demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function groupKey(row) {
    return `${row.city_id}|${row.address_key}|${row.subtype}|${row.demo ? 1 : 0}`;
  }
  function recordIdFor(key) {
    return `g_${sha256(key).slice(0, 24)}`;
  }
  function contributorHash(contributorId, purpose = 'observation') {
    if (typeof contributorId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(contributorId)) {
      throw Object.assign(new Error('Invalid contributor id'), { code: 'INVALID_CONTRIBUTOR' });
    }
    return createHmac('sha256', hmacSecret).update(`${purpose}:${contributorId}`).digest('hex');
  }

  function buildGroups({ includeHidden = false } = {}) {
    const hidden = new Set(stmtHidden.all().map((row) => row.record_id));
    const buckets = new Map();
    for (const row of stmtAll.all()) {
      const key = groupKey(row);
      const id = recordIdFor(key);
      if (!includeHidden && hidden.has(id)) continue;
      let bucket = buckets.get(id);
      if (!bucket) {
        bucket = {
          id,
          key,
          cityId: row.city_id,
          address: row.address,
          category: row.category,
          subtype: row.subtype,
          unit: row.unit,
          demo: Boolean(row.demo),
          sourceName: row.source_name ?? null,
          sourceUrl: row.source_url ?? null,
          sourceDate: row.source_date ?? null,
          sourceScope: row.source_scope ?? null,
          lats: [],
          lngs: [],
          amounts: [],
          quantities: [],
          normalized: [],
          dates: [],
          areas: [],
          rooms: [],
          residents: [],
          count: 0,
          contributors: new Set(),
        };
        buckets.set(id, bucket);
      }
      bucket.lats.push(row.lat);
      bucket.lngs.push(row.lng);
      bucket.amounts.push(row.amount);
      bucket.quantities.push(row.quantity);
      bucket.normalized.push(row.amount / row.quantity);
      bucket.dates.push(row.observed_on);
      if (typeof row.area_m2 === 'number') bucket.areas.push(row.area_m2);
      if (typeof row.rooms === 'number') bucket.rooms.push(row.rooms);
      if (typeof row.residents === 'number') bucket.residents.push(row.residents);
      bucket.count += 1;
      bucket.contributors.add(row.contributor_hash);
    }
    const groups = [];
    for (const bucket of buckets.values()) {
      const category = categoriesById.get(bucket.category);
      // Городской ориентир из открытого источника — не пользовательский чек:
      // показываем его без порога подтверждений, но с явным source/scope.
      const threshold = bucket.sourceName ? 1 : category?.threshold ?? 1;
      const confirmations = bucket.contributors.size;
      const restricted = confirmations < threshold;
      const dates = [...bucket.dates].sort();
      const group = {
        id: bucket.id,
        cityId: bucket.cityId,
        address: bucket.address,
        category: bucket.category,
        subtype: bucket.subtype,
        unit: bucket.unit,
        lat: round(bucket.lats.reduce((a, b) => a + b, 0) / bucket.lats.length, 6),
        lng: round(bucket.lngs.reduce((a, b) => a + b, 0) / bucket.lngs.length, 6),
        demo: bucket.demo,
        kind:
          bucket.category === 'rent'
            ? 'listing'
            : bucket.sourceName
              ? 'market'
              : bucket.demo
                ? 'demo'
                : 'receipts',
        source: bucket.sourceName
          ? {
              name: bucket.sourceName,
              url: bucket.sourceUrl,
              date: bucket.sourceDate,
              scope: bucket.sourceScope,
            }
          : null,
        confirmations,
        threshold,
        restricted,
        needed: restricted ? threshold - confirmations : 0,
        latestDate: dates[dates.length - 1],
        earliestDate: dates[0],
        receiptCount: bucket.count,
        receiptSum: round(bucket.amounts.reduce((sum, amount) => sum + amount, 0), 2),
        areaM2: bucket.areas.length ? round(median(bucket.areas), 1) : null,
        rooms: bucket.rooms.length ? Math.round(median(bucket.rooms)) : null,
        residents: bucket.residents.length ? Math.round(median(bucket.residents)) : null,
      };
      if (restricted) {
        group.price = null;
        group.range = null;
        group.amount = null;
        group.quantity = null;
        group.receiptSum = null;
        group.areaM2 = null;
        group.rooms = null;
        group.residents = null;
      } else {
        group.price = round(median(bucket.normalized), 2);
        group.range = [round(Math.min(...bucket.normalized), 2), round(Math.max(...bucket.normalized), 2)];
        group.amount = round(median(bucket.amounts), 2);
        group.quantity = round(median(bucket.quantities), 3);
      }
      groups.push(group);
    }
    return groups;
  }

  function listGroups(filters = {}) {
    const city = filters.cityId ? String(filters.cityId) : '';
    const category = filters.category ? String(filters.category) : '';
    const subtype = filters.subtype ? String(filters.subtype) : '';
    const q = filters.q ? String(filters.q).trim().toLocaleLowerCase('ru-RU') : '';
    return buildGroups()
      .filter((group) => (city ? group.cityId === city : true))
      .filter((group) => (category ? group.category === category : true))
      .filter((group) => (subtype ? group.subtype === subtype : true))
      .filter((group) => (q ? group.address.toLocaleLowerCase('ru-RU').includes(q) : true))
      .sort((a, b) => {
        if (a.demo !== b.demo) return a.demo ? 1 : -1;
        return b.confirmations - a.confirmations || b.latestDate.localeCompare(a.latestDate);
      });
  }

  function getGroup(recordId) {
    return buildGroups().find((group) => group.id === recordId) ?? null;
  }

  function addObservation(value, contributorId) {
    const hash = contributorHash(contributorId, 'observation');
    const key = addressKey(value.address);
    const fingerprint = sha256(
      [
        value.cityId,
        key,
        value.subtype,
        value.amount.toFixed(2),
        value.quantity.toFixed(3),
        value.date,
        hash,
      ].join('|'),
    );
    const id = randomUUID();
    try {
      stmtInsert.run(
        id,
        value.cityId,
        value.address,
        key,
        value.lat,
        value.lng,
        value.category,
        value.subtype,
        value.amount,
        value.quantity,
        value.areaM2 ?? null,
        value.rooms ?? null,
        value.residents ?? null,
        value.unit,
        value.date,
        hash,
        fingerprint,
        0,
        nowIso(),
      );
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) {
        return { ok: false, code: 'DUPLICATE' };
      }
      throw error;
    }
    return { ok: true, recordId: recordIdFor(`${value.cityId}|${key}|${value.subtype}|0`) };
  }

  function seedDemo(groups, today) {
    const seeded = db.prepare("SELECT value FROM meta WHERE key = 'demo_seed_v5'").get();
    if (seeded) return { seeded: false, reason: 'already_seeded' };
    // Демо-набор версионируется: старые вымышленные записи заменяем, реальные не трогаем.
    db.prepare('DELETE FROM observations WHERE demo = 1').run();
    const insert = db.prepare(`
      INSERT OR IGNORE INTO observations
        (id, city_id, address, address_key, lat, lng, category, subtype,
         amount, quantity, unit, observed_on, contributor_hash, fingerprint, demo,
         source_name, source_url, source_date, source_scope, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
    `);
    let rows = 0;
    for (const group of groups) {
      const spec = subtypes[group.subtype];
      if (!spec) throw new Error(`Unknown demo subtype: ${group.subtype}`);
      const n = group.confirmations;
      const isMarket = Boolean(group.source);
      for (let i = 0; i < n; i += 1) {
        const quantity = group.quantities[i % group.quantities.length];
        const factor = [1, 1.012, 0.99, 1.004, 0.997][i % 5];
        const amount = round(group.price * factor * quantity, 2);
        const address = group.address;
        const key = addressKey(address);
        const observedOn = group.observedOn ?? isoDateMinusDays(today, (group.daysAgo ?? 1) + i * 6);
        const hash = isMarket
          ? sha256(`market-source:${group.source.name}:${group.source.url}`)
          : sha256(`demo-contributor:${group.subtype}:${group.cityId}:${key}:${i}`);
        const fingerprint = sha256(
          `${isMarket ? 'market' : 'demo'}:${group.cityId}|${key}|${group.subtype}|${amount.toFixed(2)}|${quantity.toFixed(3)}|${i}`,
        );
        insert.run(
          `${isMarket ? 'market' : 'demo'}_${sha256(`${group.cityId}|${key}|${group.subtype}|${i}`).slice(0, 24)}`,
          group.cityId,
          address,
          key,
          group.lat + (i % 3 === 0 ? 0 : (i % 3 === 1 ? 0.0004 : -0.0004)),
          group.lng + (i % 3 === 0 ? 0 : (i % 3 === 1 ? 0.0003 : -0.0003)),
          spec.category,
          group.subtype,
          amount,
          quantity,
          spec.unit,
          observedOn,
          hash,
          fingerprint,
          group.source?.name ?? null,
          group.source?.url ?? null,
          group.source?.date ?? null,
          group.source?.scope ?? null,
          nowIso(),
        );
        rows += 1;
      }
    }
    db.prepare("INSERT OR REPLACE INTO meta(key, value) VALUES ('demo_seed_v5', ?)").run(nowIso());
    return { seeded: true, rows };
  }

  function addReport(value, contributorId) {
    const existing = buildGroups({ includeHidden: true }).find((group) => group.id === value.recordId);
    if (!existing) return { ok: false, code: 'NOT_FOUND' };
    const hash = contributorHash(contributorId, 'report');
    db.prepare(
      `INSERT OR IGNORE INTO reports(record_id, reason, comment, reporter_hash, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(value.recordId, value.reason, value.comment, hash, nowIso());
    const counts = db
      .prepare('SELECT COUNT(DISTINCT reporter_hash) AS n, MAX(reason = ?) AS has_pii FROM reports WHERE record_id = ?')
      .get('personal_data', value.recordId);
    const total = Number(counts.n);
    const hideNow = Boolean(counts.has_pii) || total >= 3 || value.reason === 'personal_data';
    const alreadyHidden = db.prepare('SELECT 1 FROM hidden_groups WHERE record_id = ?').get(value.recordId);
    if (hideNow && !alreadyHidden) {
      db.prepare(
        'INSERT INTO hidden_groups(record_id, hidden_at, reason, auto) VALUES (?, ?, ?, 1)',
      ).run(value.recordId, nowIso(), value.reason);
    }
    return { ok: true, hidden: Boolean(hideNow || alreadyHidden), reports: total };
  }

  function listReports() {
    const rows = db
      .prepare('SELECT id, record_id, reason, comment, created_at FROM reports ORDER BY id DESC LIMIT 500')
      .all();
    return rows.map((row) => ({
      id: Number(row.id),
      recordId: row.record_id,
      reason: row.reason,
      comment: row.comment,
      createdAt: row.created_at,
    }));
  }

  function setHidden(recordId, hidden) {
    const exists = buildGroups({ includeHidden: true }).some((group) => group.id === recordId);
    if (!exists) return { ok: false, code: 'NOT_FOUND' };
    if (hidden) {
      db.prepare(
        `INSERT INTO hidden_groups(record_id, hidden_at, reason, auto)
         VALUES (?, ?, 'admin', 0)
         ON CONFLICT(record_id) DO UPDATE SET hidden_at = excluded.hidden_at, reason = 'admin', auto = 0`,
      ).run(recordId, nowIso());
    } else {
      db.prepare('DELETE FROM hidden_groups WHERE record_id = ?').run(recordId);
      db.prepare('DELETE FROM reports WHERE record_id = ?').run(recordId);
    }
    return { ok: true, hidden };
  }

  function stats() {
    const observations = Number(db.prepare('SELECT COUNT(*) AS n FROM observations').get().n);
    const groups = buildGroups({ includeHidden: true }).length;
    const hidden = Number(db.prepare('SELECT COUNT(*) AS n FROM hidden_groups').get().n);
    return { observations, groups, hidden };
  }

  return {
    listGroups,
    getGroup,
    addObservation,
    seedDemo,
    addReport,
    listReports,
    setHidden,
    stats,
    _db: db,
  };
}

export { createRepository };
