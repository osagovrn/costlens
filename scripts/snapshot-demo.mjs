#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase, createRepository } from '../server/repo.mjs';
import { DEMO_GROUPS } from '../server/demo-data.mjs';
import { dateInMoscow } from '../server/validation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = openDatabase(':memory:');
const repo = createRepository(db, { hmacSecret: 'snapshot-only-not-a-secret' });
repo.seedDemo(DEMO_GROUPS, dateInMoscow());
const payload = {
  generatedAt: new Date().toISOString(),
  records: repo.listGroups(),
};
mkdirSync(path.join(root, 'src', 'data'), { recursive: true });
writeFileSync(
  path.join(root, 'src', 'data', 'demo-records.json'),
  JSON.stringify(payload, null, 2) + '\n',
  'utf8',
);
console.log(`Demo snapshot: ${payload.records.length} groups for ${dateInMoscow()}`);
db.close();
