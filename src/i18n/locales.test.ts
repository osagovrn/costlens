import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'locales');
const locales = ['ru', 'en', 'de', 'es', 'fr', 'zh'];
const maps = Object.fromEntries(
  locales.map((locale) => [
    locale,
    JSON.parse(readFileSync(path.join(dir, `${locale}.json`), 'utf8')) as Record<string, string>,
  ]),
);
const baseKeys = Object.keys(maps.ru).sort();

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe('переводы', () => {
  it('во всех шести языках одинаковый набор ключей', () => {
    expect(readdirSync(dir).filter((file) => file.endsWith('.json')).sort()).toEqual(
      locales.map((locale) => `${locale}.json`).sort(),
    );
    for (const locale of locales) {
      expect(Object.keys(maps[locale]).sort(), locale).toEqual(baseKeys);
    }
  });

  it('нет пустых строк и подстановки не потеряны', () => {
    for (const locale of locales) {
      for (const key of baseKeys) {
        const value = maps[locale][key];
        expect(value.trim().length, `${locale}:${key}`).toBeGreaterThan(0);
        if (locale !== 'ru') {
          expect(placeholders(value), `${locale}:${key}`).toEqual(placeholders(maps.ru[key]));
        }
      }
    }
  });
});
