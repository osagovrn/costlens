import { catalog, citiesById, subtypes } from './catalog.mjs';

const ALLOWED_FIELDS = new Set([
  'category',
  'subtype',
  'cityId',
  'address',
  'lat',
  'lng',
  'amount',
  'quantity',
  'areaM2',
  'rooms',
  'residents',
  'date',
  'consent',
]);

const PII_FIELD_HINTS = /^(?:image|file|photo|raw|rawText|text|ocr|fullName|name|fio|phone|email|card|cardNumber|account|apartment|flat|kv|qr|passport|snils|inn|comment|message|title|unit)$/i;

export const PII_PATTERNS = [
  {
    kind: 'email',
    re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu,
  },
  {
    kind: 'phone',
    re: /(?<!\d[ \t()\-]*)(?:\+?\d[ \t()\-]*){10,12}(?![ \t()\-]*\d)/gu,
  },
  {
    kind: 'apartment',
    re: /(?<![А-Яа-яЁёA-Za-z])(?:кв\.?|квартира|апартаменты|подъезд|офис|помещение)\s*[№#]?\s*\d+/giu,
  },
  {
    kind: 'card',
    re: /\b(?:\d[ -]?){13,19}\b/gu,
  },
  {
    kind: 'account',
    re: /(?<![А-Яа-яЁёA-Za-z])(?:л\/с|лицевой\s+сч[её]т|сч[её]т|р\/с|бик|инн|снилс|киас)\s*[№#:]?\s*\d{5,}/giu,
  },
  {
    kind: 'name',
    re: /(?<![А-Яа-яЁёA-Za-z])(?:ФИО|фио|плательщик|покупатель|владелец|собственник)\s*:?\s*[А-ЯЁA-Z][а-яёa-z]+\s+[А-ЯЁA-Z][а-яёa-z]+(?![А-Яа-яЁёA-Za-z])/giu,
  },
];

export function findPii(text) {
  const found = new Set();
  for (const { kind, re } of PII_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(String(text))) found.add(kind);
  }
  return [...found];
}

export function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function normalizeAddress(address) {
  return String(address).normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/ё/gi, 'е');
}

export function addressKey(address) {
  return normalizeAddress(address)
    .toLocaleLowerCase('ru-RU')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function dateInMoscow(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function dayNumber(dateString) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (!m) return NaN;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return NaN;
  }
  return Math.floor(ms / 86_400_000);
}

export function daysBetween(from, to) {
  return dayNumber(to) - dayNumber(from);
}

function fail(code, field) {
  return { ok: false, code, field };
}

function haversineKm(a, b) {
  const rad = (v) => (v * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(s));
}

/**
 * Строгий allowlist-валидатор. Возвращает нормализованные поля, пригодные для БД.
 * Ничего из сырого чека сюда не попадает.
 */
export function validateObservation(input, options = {}) {
  const today = options.today ?? dateInMoscow();
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('INVALID_BODY');
  }
  const keys = Object.keys(input);
  const unknown = keys.filter((key) => !ALLOWED_FIELDS.has(key));
  if (unknown.some((key) => PII_FIELD_HINTS.test(key))) {
    return fail('PII_FIELD', unknown.find((key) => PII_FIELD_HINTS.test(key)));
  }
  if (unknown.length) return fail('INVALID_FIELDS', unknown[0]);

  const { subtype, cityId, address, lat, lng, amount, quantity, date, consent } = input;
  if (typeof subtype !== 'string' || !Object.hasOwn(subtypes, subtype)) {
    return fail('INVALID_SUBTYPE', 'subtype');
  }
  const spec = subtypes[subtype];
  if (input.category !== undefined && input.category !== spec.category) {
    return fail('INVALID_CATEGORY', 'category');
  }
  const city = citiesById.get(cityId);
  if (!city) return fail('INVALID_CITY', 'cityId');

  if (consent !== true) return fail('CONSENT_REQUIRED', 'consent');
  if (typeof address !== 'string') return fail('INVALID_ADDRESS', 'address');
  if (/[\u0000-\u001f\u007f]/.test(address)) return fail('INVALID_ADDRESS', 'address');
  const cleanAddress = normalizeAddress(address);
  if (cleanAddress.length < 3 || cleanAddress.length > 140) {
    return fail('INVALID_ADDRESS', 'address');
  }
  if (!/[A-Za-zА-Яа-яЁё0-9]/.test(cleanAddress)) {
    return fail('INVALID_ADDRESS', 'address');
  }
  if (findPii(cleanAddress).length) return fail('PII_IN_ADDRESS', 'address');

  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return fail('INVALID_COORDS', 'lat');
  }
  if (haversineKm({ lat, lng }, city.center) > city.radiusKm) {
    return fail('OUTSIDE_CITY', 'lat');
  }

  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return fail('INVALID_AMOUNT', 'amount');
  }
  if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0) {
    return fail('INVALID_QUANTITY', 'quantity');
  }
  const roundedAmount = round(amount, 2);
  const roundedQuantity = round(quantity, 3);
  const [minAmount, maxAmount] = catalog.amountRange;
  if (roundedAmount < minAmount || roundedAmount > maxAmount) {
    return fail('INVALID_AMOUNT', 'amount');
  }
  const [minQty, maxQty] = catalog.quantityRanges[spec.unit];
  if (roundedQuantity < minQty || roundedQuantity > maxQty) {
    return fail('INVALID_QUANTITY', 'quantity');
  }
  const normalized = roundedAmount / roundedQuantity;
  const [minNormalized, maxNormalized] = spec.range;
  if (normalized < minNormalized || normalized > maxNormalized) {
    return fail('OUT_OF_RANGE', 'amount');
  }

  // Необязательные сведения о квартире — только для ЖКХ. Номер квартиры
  // не принимаем: поле areaM2 — площадь, rooms — число комнат (0 = студия).
  let areaM2 = null;
  let rooms = null;
  let residents = null;
  if (spec.category === 'utilities') {
    if (input.areaM2 !== undefined && input.areaM2 !== null) {
      if (typeof input.areaM2 !== 'number' || !Number.isFinite(input.areaM2)) {
        return fail('INVALID_AREA', 'areaM2');
      }
      areaM2 = round(input.areaM2, 1);
      if (areaM2 < 5 || areaM2 > 500) return fail('INVALID_AREA', 'areaM2');
    }
    if (input.rooms !== undefined && input.rooms !== null) {
      if (!Number.isInteger(input.rooms) || input.rooms < 0 || input.rooms > 20) {
        return fail('INVALID_ROOMS', 'rooms');
      }
      rooms = input.rooms;
    }
    if (input.residents !== undefined && input.residents !== null) {
      if (!Number.isInteger(input.residents) || input.residents < 1 || input.residents > 20) {
        return fail('INVALID_RESIDENTS', 'residents');
      }
      residents = input.residents;
    }
    // У «итога за месяц» количество — это площадь квартиры в м².
    // Для такого чека площадь можно не вводить дважды.
    if (areaM2 === null && subtype === 'utilities_total') areaM2 = roundedQuantity;
  } else if (
    (input.areaM2 !== undefined && input.areaM2 !== null) ||
    (input.rooms !== undefined && input.rooms !== null) ||
    (input.residents !== undefined && input.residents !== null)
  ) {
    return fail(
      'INVALID_FIELDS',
      input.areaM2 !== undefined && input.areaM2 !== null
        ? 'areaM2'
        : input.rooms !== undefined && input.rooms !== null
          ? 'rooms'
          : 'residents',
    );
  }

  if (typeof date !== 'string' || Number.isNaN(dayNumber(date))) {
    return fail('INVALID_DATE', 'date');
  }
  const age = daysBetween(date, today);
  if (age < -1) return fail('FUTURE_DATE', 'date');
  if (age > 540) return fail('TOO_OLD', 'date');

  return {
    ok: true,
    value: {
      category: spec.category,
      subtype,
      unit: spec.unit,
      cityId,
      address: cleanAddress,
      lat: round(lat, 6),
      lng: round(lng, 6),
      amount: roundedAmount,
      quantity: roundedQuantity,
      normalized: round(normalized, 2),
      date,
      areaM2,
      rooms,
      residents,
    },
  };
}

export function validateReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fail('INVALID_BODY');
  }
  const allowed = new Set(['recordId', 'reason', 'comment']);
  const unknown = Object.keys(input).filter((key) => !allowed.has(key));
  if (unknown.length) return fail('INVALID_FIELDS', unknown[0]);
  const { recordId, reason, comment } = input;
  if (typeof recordId !== 'string' || !/^g_[a-f0-9]{24}$/.test(recordId)) {
    return fail('INVALID_RECORD_ID', 'recordId');
  }
  if (typeof reason !== 'string' || !catalog.reasons.includes(reason)) {
    return fail('INVALID_REASON', 'reason');
  }
  if (comment !== undefined && comment !== null && typeof comment !== 'string') {
    return fail('INVALID_COMMENT', 'comment');
  }
  const cleanComment =
    typeof comment === 'string' ? comment.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
  if (cleanComment && findPii(cleanComment).length) {
    return fail('PII_IN_COMMENT', 'comment');
  }
  return { ok: true, value: { recordId, reason, comment: cleanComment } };
}
