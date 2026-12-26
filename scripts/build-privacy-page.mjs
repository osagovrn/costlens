import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Локальная страница политики: чтобы документ открывался с сайта,
// а ссылки на репозиторий и исходный код в интерфейсе не требовались.
const root = new URL('../', import.meta.url);
const md = readFileSync(new URL('docs/PRIVACY.md', root), 'utf8').replace(/\r\n/g, '\n');

function escapeHtml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inline(value) {
  let text = escapeHtml(value);
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    '<a href="$2" rel="noreferrer noopener" target="_blank">$1</a>',
  );
  text = text.replace(/  \n/g, '<br />');
  return text;
}

const blocks = [];
let paragraph = [];
let list = [];
let quote = [];

function flushParagraph() {
  if (!paragraph.length) return;
  blocks.push(`<p>${inline(paragraph.join(' '))}</p>`);
  paragraph = [];
}
function flushList() {
  if (!list.length) return;
  blocks.push(`<ul>${list.map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`);
  list = [];
}
function flushQuote() {
  if (!quote.length) return;
  blocks.push(`<blockquote>${inline(quote.join(' '))}</blockquote>`);
  quote = [];
}
function flush() {
  flushParagraph();
  flushList();
  flushQuote();
}

for (const rawLine of md.split('\n')) {
  const line = rawLine.trimEnd();
  if (!line.trim()) {
    flush();
  } else if (/^###\s+/.test(line)) {
    flush();
    blocks.push(`<h3>${inline(line.replace(/^###\s+/, ''))}</h3>`);
  } else if (/^##\s+/.test(line)) {
    flush();
    blocks.push(`<h2>${inline(line.replace(/^##\s+/, ''))}</h2>`);
  } else if (/^#\s+/.test(line)) {
    flush();
    blocks.push(`<h1>${inline(line.replace(/^#\s+/, ''))}</h1>`);
  } else if (/^>\s?/.test(line)) {
    flushParagraph();
    flushList();
    quote.push(line.replace(/^>\s?/, ''));
  } else if (/^-\s+/.test(line)) {
    flushParagraph();
    flushQuote();
    list.push(line.replace(/^-\s+/, ''));
  } else {
    flushList();
    flushQuote();
    paragraph.push(line.trim());
  }
}
flush();

const html = [
  '<!doctype html>',
  '<html lang="ru">',
  '<head>',
  '<meta charset="utf-8" />',
  '<meta name="viewport" content="width=device-width, initial-scale=1" />',
  '<meta name="robots" content="noindex,follow" />',
  '<title>Политика обработки данных CostLens</title>',
  '<style>',
  ':root { color-scheme: light; }',
  'body { margin: 0; background: #f6f2e9; color: #2b2418; font: 16px/1.65 Georgia, "Times New Roman", serif; }',
  'main { width: min(780px, calc(100% - 32px)); margin: 28px auto 56px; padding: 32px 34px; background: #fffdf8; border: 1px solid #dfd4bd; border-radius: 18px; box-shadow: 0 12px 30px rgba(70, 50, 20, 0.08); }',
  'h1 { margin: 0 0 22px; font: 700 30px/1.2 Georgia, serif; color: #3a2a10; }',
  'h2 { margin: 28px 0 10px; font-size: 20px; line-height: 1.3; color: #5d431a; }',
  'p { margin: 10px 0; }',
  'blockquote { margin: 18px 0; padding: 12px 16px; border-left: 3px solid #c99b4e; background: #faf3e4; border-radius: 0 8px 8px 0; }',
  'ul { margin: 10px 0; padding-left: 24px; }',
  'a { color: #8a5a16; }',
  'code { font: 0.9em/1.4 ui-monospace, Consolas, monospace; background: #f2ebdc; padding: 1px 4px; border-radius: 4px; }',
  '.back { display: inline-block; margin-bottom: 18px; font: 600 15px/1.4 system-ui, sans-serif; text-decoration: none; }',
  '.note { color: #6a5c45; font-size: 13px; margin-top: 30px; }',
  '</style>',
  '</head>',
  '<body>',
  '<main>',
  '<a class="back" href="./">← Вернуться на карту</a>',
  ...blocks,
  '<p class="note">CostLens · политика опубликована на самом сайте; изображения и сырой текст квитанций не отправляются на сервер.</p>',
  '</main>',
  '</body>',
  '</html>',
  '',
].join('\n');

const target = new URL('public/privacy.html', root);
mkdirSync(dirname(fileURLToPath(target)), { recursive: true });
writeFileSync(target, html);
console.log('privacy page built');
