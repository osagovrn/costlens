#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_URL = 'https://www.cbr.ru/scripts/XML_daily.asp';
export const RATES_URL = SOURCE_URL;
export const WANTED = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'CNY', 'JPY', 'KRW', 'INR', 'IDR', 'BRL', 'TRY', 'AED', 'SAR'];
const TARGET = path.join(root, 'shared', 'rates-fallback.json');

export function parseCbrXml(xml, wanted = WANTED) {
  const dateMatch = xml.match(/<ValCurs[^>]*Date="([^"]+)"/i);
  if (!dateMatch) throw new Error('CBR: not a ValCurs document');
  const [dd, mm, yyyy] = dateMatch[1].split('.').map(Number);
  const date = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  const rates = { RUB: 1 };
  for (const code of wanted) {
    const re = new RegExp(
      `<Valute\\b[^>]*>[\\s\\S]*?<CharCode>${code}</CharCode>[\\s\\S]*?<Nominal>(\\d+)</Nominal>[\\s\\S]*?<Value>([\\d.,]+)</Value>[\\s\\S]*?</Valute>`,
      'i',
    );
    const m = xml.match(re);
    if (!m) throw new Error(`CBR: no rate for ${code}`);
    const value = Number(m[2].replace(',', '.'));
    const nominal = Number(m[1]);
    if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(nominal) || nominal <= 0) {
      throw new Error(`CBR: invalid rate for ${code}`);
    }
    rates[code] = Number((value / nominal).toFixed(6));
  }
  return {
    base: 'RUB',
    date,
    source: 'ЦБ РФ',
    sourceUrl: SOURCE_URL,
    fetchedAt: new Date().toISOString(),
    rates,
  };
}

async function main() {
  const response = await fetch(SOURCE_URL, {
    headers: { 'User-Agent': 'CostLens/1.0 (+https://github.com/osagovrn/costlens)' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`CBR HTTP ${response.status}`);
  const xml = new TextDecoder('windows-1251').decode(await response.arrayBuffer());
  const payload = parseCbrXml(xml);
  await writeFile(TARGET, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log('Rates updated:', payload.date, payload.rates);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
