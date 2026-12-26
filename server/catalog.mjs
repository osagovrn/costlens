import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT = root;

export const catalog = JSON.parse(readFileSync(path.join(root, 'shared', 'catalog.json'), 'utf8'));
export const fallbackRates = JSON.parse(
  readFileSync(path.join(root, 'shared', 'rates-fallback.json'), 'utf8'),
);

export const citiesById = new Map(catalog.cities.map((city) => [city.id, city]));
export const subtypes = catalog.subtypes;
export const categoriesById = new Map(catalog.categories.map((category) => [category.id, category]));
