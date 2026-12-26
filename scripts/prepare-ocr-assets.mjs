#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nm = path.join(root, 'node_modules');
const out = path.join(root, 'public', 'ocr');
const coreOut = path.join(out, 'core');
mkdirSync(coreOut, { recursive: true });

const workerSource = path.join(nm, 'tesseract.js', 'dist', 'worker.min.js');
if (!existsSync(workerSource)) {
  console.error('Не найден tesseract.js. Сначала выполните npm ci (или npm install).');
  process.exit(1);
}
cpSync(workerSource, path.join(out, 'worker.min.js'));

const coreDir = path.join(nm, 'tesseract.js-core');
const coreFiles = readdirSync(coreDir).filter((file) =>
  /^tesseract-core(?:-simd|-relaxedsimd)?-lstm\.wasm\.js$/.test(file),
);
for (const file of coreFiles) cpSync(path.join(coreDir, file), path.join(coreOut, file));

const languages = {
  eng: 'eng',
  rus: 'rus',
  chi_sim: 'chi_sim',
  chi_tra: 'chi_tra',
  spa: 'spa',
  deu: 'deu',
  fra: 'fra',
  ita: 'ita',
  por: 'por',
  jpn: 'jpn',
  kor: 'kor',
  ara: 'ara',
  hin: 'hin',
  tur: 'tur',
  ind: 'ind',
};
let total = 0;
for (const [pkg, code] of Object.entries(languages)) {
  const src = path.join(nm, '@tesseract.js-data', pkg, '4.0.0_best_int', `${pkg}.traineddata.gz`);
  if (!existsSync(src)) {
    console.error(`Не найдена OCR-модель ${pkg}: ${src}`);
    process.exit(1);
  }
  cpSync(src, path.join(out, `${code}.traineddata.gz`));
  total += statSync(src).size;
}
console.log(
  `OCR assets ready: ${coreFiles.length} core builds, ${Object.keys(languages).length} languages, ${(total / 1048576).toFixed(1)} MiB models`,
);
