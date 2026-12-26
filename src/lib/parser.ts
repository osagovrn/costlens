import type { CategoryId, SubtypeId, Unit } from '../types';
import { AMOUNT_RANGE, QUANTITY_RANGES, SUBTYPES } from './catalog';
import { scanPii, type PiiKind } from './privacy';

export type ParserNote =
  | 'discount'
  | 'estimatedQuantity'
  | 'estimatedTotal'
  | 'noQuantity'
  | 'manual';

export interface ParsedReceipt {
  category: CategoryId | null;
  subtype: SubtypeId | null;
  amount: number | null;
  quantity: number | null;
  date: string;
  dateRecognized: boolean;
  notes: ParserNote[];
  piiCounts: Partial<Record<PiiKind, number>>;
  source: 'fuel' | 'utilities' | 'products' | 'unknown';
}

const NUMBER_RE = /\d{1,3}(?:[ \u00A0]\d{3})+(?:[.,]\d{1,3})?|\d+(?:[.,]\d{1,3})?/g;

export function parseNumberToken(raw: string): number | null {
  let s = raw.replace(/\s+/g, '').replace(/[^\d.,-]/g, '');
  if (!s) return null;
  const negative = s.startsWith('-');
  s = s.replace(/-/g, '');
  const commas = (s.match(/,/g) ?? []).length;
  const dots = (s.match(/\./g) ?? []).length;
  if (commas && dots) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (commas > 1) {
    const parts = s.split(',');
    if (parts[parts.length - 1].length <= 2 && parts.slice(0, -1).every((part) => part.length <= 3)) {
      s = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (commas === 1) {
    const [left, right] = s.split(',');
    s = right.length <= 2 ? `${left}.${right}` : `${left}${right}`;
  } else if (dots > 1) {
    const parts = s.split('.');
    if (parts[parts.length - 1].length <= 2) {
      s = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
    } else {
      s = s.replace(/\./g, '');
    }
  }
  const number = Number(s);
  if (!Number.isFinite(number)) return null;
  return negative ? -number : number;
}

export function extractNumbers(input: string): number[] {
  return [...input.matchAll(NUMBER_RE)]
    .map((match) => parseNumberToken(match[0]))
    .filter((value): value is number => value !== null);
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function dayNumber(dateString: string): number {
  const [y, m, d] = dateString.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function normalizeText(text: string): string {
  return text
    .replace(/\u00A0/g, ' ')
    .replace(/[|¦]/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[₽]/g, ' ₽ ')
    .replace(/\r/g, '\n');
}

function splitLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const FUEL_RE =
  /АЗС|А[ИI]\s*[- ]?\s*(?:92|95|98)(?!\d)|БЕНЗИН|ДИЗЕЛ|(?<![А-Яа-яЁёA-Za-z])ДТ(?![А-Яа-яЁёA-Za-z])|ТОПЛИВ|ПРОПАН|(?<![А-Яа-яЁёA-Za-z])МЕТАН(?![А-Яа-яЁёA-Za-z])|\bLPG\b|\bCNG\b|PETROL|GASOLINE|DIESEL|BENZIN|GASOLINA|GASOIL|CARBURANT|汽油|柴油|燃油/iu;
const UTILITY_RE =
  /ЖКХ|КВИТАНЦ|ЕПД|ПЛАТЕЖН\w*\s+ДОКУМЕНТ|СОДЕРЖАНИЕ\s+ЖИЛ|ОТОПЛЕН|ГОРЯЧАЯ\s+ВОДА|ХОЛОДНАЯ\s+ВОДА|(?<![А-Яа-яЁёA-Za-z])ГВС(?![А-Яа-яЁёA-Za-z])|(?<![А-Яа-яЁёA-Za-z])ХВС(?![А-Яа-яЁёA-Za-z])|ЭЛЕКТРОЭНЕРГ|ЭЛЕКТРОСНАБЖ|ВОДООТВЕД|КАПИТАЛЬН\w*\s+РЕМОНТ|NEBENKOSTEN|HEIZUNG|WARMWASSER|KALTWASSER|STROMRECHNUNG|CALEFACCI|AGUA\s+CALIENTE|AGUA\s+FRIA|ELECTRICIDAD|CHAUFFAGE|EAU\s+CHAUDE?|EAU\s+FROIDE|ÉLECTRICITÉ|ELECTRICITE|水电|物业费|供暖|电费|燃气费/iu;
const PRODUCT_RE =
  /ПРОДУКТ|СУПЕРМАРКЕТ|МАГАЗИН|АПТЕК|GROCERY|SUPERMARKET|PHARMACY|LEBENSMITTEL|SUPERMARKT|APOTHEKE|SUPERMERCADO|FARMACIA|SUPERMARCHÉ|PHARMACIE|超市|药房|食品/iu;

const FUEL_SUBTYPE_PATTERNS: Array<[SubtypeId, RegExp]> = [
  [
    'ai98',
    /А[ИI]\s*[- ]?\s*98(?!\d)|(?:БЕНЗИН|PETROL|GASOLINE|BENZIN|GASOLINA|ESSENCE|汽油)[^\n]{0,20}98(?!\d)/iu,
  ],
  [
    'ai95',
    /А[ИI]\s*[- ]?\s*95(?!\d)|(?:БЕНЗИН|PETROL|GASOLINE|BENZIN|GASOLINA|ESSENCE|汽油)[^\n]{0,20}95(?!\d)/iu,
  ],
  [
    'ai92',
    /А[ИI]\s*[- ]?\s*92(?!\d)|(?:БЕНЗИН|PETROL|GASOLINE|BENZIN|GASOLINA|ESSENCE|汽油)[^\n]{0,20}92(?!\d)/iu,
  ],
  ['diesel', /(?<![А-Яа-яЁёA-Za-z])ДТ(?![А-Яа-яЁёA-Za-z])|ДИЗЕЛ|DIESEL|GASOIL|柴油/iu],
  ['gas', /(?<![А-Яа-яЁёA-Za-z])ГАЗ(?![А-Яа-яЁёA-Za-z])|ПРОПАН|(?<![А-Яа-яЁёA-Za-z])МЕТАН(?![А-Яа-яЁёA-Za-z])|\bLPG\b|\bCNG\b|PROPANE|BUTANE|液化气|天然气/iu],
];

const UTILITY_SUBTYPE_PATTERNS: Array<[SubtypeId, RegExp]> = [
  ['heating', /ОТОПЛЕН|ТЕПЛОСНАБЖ|HEIZUNG|HEIZKOSTEN|CALEFACCI|CHAUFFAGE|供暖/iu],
  ['hot_water', /ГОРЯЧАЯ\s+ВОДА|(?<![А-Яа-яЁёA-Za-z])ГВС(?![А-Яа-яЁёA-Za-z])|WARMWASSER|AGUA\s+CALIENTE|EAU\s+CHAUDE?|热水/iu],
  ['cold_water', /ХОЛОДНАЯ\s+ВОДА|(?<![А-Яа-яЁёA-Za-z])ХВС(?![А-Яа-яЁёA-Za-z])|KALTWASSER|AGUA\s+FRIA|EAU\s+FROIDE|冷水/iu],
  [
    'electricity',
    /ЭЛЕКТРОЭНЕРГ|ЭЛЕКТРОСНАБЖ|(?<![А-Яа-яЁёA-Za-z])КВТ\s*[·.]?\s*Ч(?![А-Яа-яЁёA-Za-z])|STROMRECHNUNG|ELECTRICIDAD|ÉLECTRICITÉ|ELECTRICITE|电费|电能/iu,
  ],
];

function findTotal(lines: string[]): number | null {
  const labels: Array<{ re: RegExp; score: number }> = [
    {
      re: /ИТОГО\s*К\s*ОПЛАТЕ|ВСЕГО\s*К\s*ОПЛАТЕ|К\s*ОПЛАТЕ|TOTAL\s*DUE|AMOUNT\s*DUE|GRAND\s*TOTAL|ZU\s*ZAHLEN|À\s*PAYER|A\s*PAYER|合计|总计|应付/iu,
      score: 3,
    },
    {
      re: /(?<![А-ЯЁA-Z])(?:ИТОГО|ВСЕГО|TOTAL|GESAMT|SUMME|IMPORTE\s+TOTAL)(?![А-ЯЁA-Z])/iu,
      score: 2,
    },
    { re: /СУММА|SUMME|IMPORTE|MONTANT|金额/iu, score: 1 },
  ];
  let best: { score: number; value: number } | null = null;
  for (const line of lines) {
    for (const { re, score } of labels) {
      const match = re.exec(line);
      if (!match) continue;
      const tail = line.slice(match.index + match[0].length);
      const inTail = extractNumbers(tail);
      const candidates = (inTail.length ? inTail : extractNumbers(line)).filter(
        (value) => value > 0 && value >= AMOUNT_RANGE[0] && value <= AMOUNT_RANGE[1],
      );
      if (!candidates.length) continue;
      const value = candidates[candidates.length - 1];
      if (!best || score > best.score || (score === best.score && value !== best.value)) {
        best = { score, value };
      }
    }
  }
  return best ? round(best.value, 2) : null;
}

function findLitres(lines: string[]): number | null {
  const re =
    /(\d+(?:[.,]\d+)?)\s*(?:л(?:итр(?:ов|а)?)?(?![А-Яа-яЁёA-Za-z])|L\b|litres?\b|liters?\b|litros?\b)/giu;
  let result: number | null = null;
  for (const line of lines) {
    for (const match of line.matchAll(re)) {
      const value = parseNumberToken(match[1]);
      if (value !== null && value >= 0.5 && value <= 500) result = value;
    }
  }
  return result === null ? null : round(result, 3);
}

function findFuelTriplet(
  lines: string[],
  subtype: SubtypeId,
): { unitPrice: number | null; quantity: number | null; amount: number | null } {
  const keyword = FUEL_SUBTYPE_PATTERNS.find(([id]) => id === subtype)?.[1];
  if (!keyword) return { unitPrice: null, quantity: null, amount: null };
  for (const line of lines) {
    if (!keyword.test(line)) continue;
    const tail = line.replace(keyword, ' ').replace(/[₽]/g, ' ');
    const numbers = extractNumbers(tail);
    if (numbers.length >= 3) {
      const [a, b, c] = numbers;
      if (a >= 10 && a <= 500 && b >= 0.5 && b <= 500 && c > 100) {
        return { unitPrice: a, quantity: b, amount: c };
      }
    }
    if (numbers.length === 2) {
      const [a, b] = numbers;
      if (a >= 10 && a <= 500 && b >= 0.5 && b <= 500) {
        return { unitPrice: a, quantity: b, amount: null };
      }
    }
  }
  return { unitPrice: null, quantity: null, amount: null };
}

function findFuelUnitPrice(lines: string[], subtype: SubtypeId): number | null {
  const keyword = FUEL_SUBTYPE_PATTERNS.find(([id]) => id === subtype)?.[1];
  if (keyword) {
    for (const line of lines) {
      if (!keyword.test(line)) continue;
      const numbers = extractNumbers(line.replace(keyword, ' '));
      const candidate = numbers.find((value) => value >= 10 && value <= 500);
      if (candidate !== undefined) return round(candidate, 2);
    }
  }
  for (const line of lines) {
    const m = line.match(/(\d+(?:[.,]\d{1,2}))\s*(?:₽|руб\.?|rub|€|\$)?\s*\/\s*(?:л|l|литр|litre|liter)/iu);
    if (m) {
      const value = parseNumberToken(m[1]);
      if (value !== null && value >= 10 && value <= 500) return round(value, 2);
    }
  }
  return null;
}

function findQuantity(
  lines: string[],
  re: RegExp,
  range: [number, number],
  priority: RegExp,
): number | null {
  let result: number | null = null;
  const priorityLines = lines.filter((line) => priority.test(line));
  const ordered = [...priorityLines, ...lines.filter((line) => !priorityLines.includes(line))];
  for (const line of ordered) {
    for (const match of line.matchAll(re)) {
      const value = parseNumberToken(match[1]);
      if (value !== null && value >= range[0] && value <= range[1]) result = value;
    }
  }
  return result === null ? null : round(result, 3);
}

function pickFuelSubtype(lines: string[], text: string): SubtypeId | null {
  let best: { subtype: SubtypeId; score: number } | null = null;
  for (const line of lines) {
    for (const [subtype, pattern] of FUEL_SUBTYPE_PATTERNS) {
      if (!pattern.test(line)) continue;
      const tail = line.replace(pattern, ' ');
      const numbers = extractNumbers(tail);
      let score = 2;
      if (numbers.some((n) => n >= 10 && n <= 500)) score += 2;
      if (/\d+\s*(?:л(?![А-Яа-яЁёA-Za-z])|L\b|литр)/iu.test(line)) score += 2;
      if (/цена|price|preis|prix|precio|单价/iu.test(line)) score += 1;
      if (!best || score > best.score) best = { subtype, score };
    }
  }
  if (best) return best.subtype;
  for (const [subtype, pattern] of FUEL_SUBTYPE_PATTERNS) {
    if (pattern.test(text)) return subtype;
  }
  return null;
}

function pickUtilitySubtype(text: string): SubtypeId {
  const matches = UTILITY_SUBTYPE_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(
    ([id]) => id,
  );
  return matches.length === 1 ? matches[0] : 'utilities_total';
}

function findDateInLines(lines: string[], today: string): { date: string; recognized: boolean } {
  const dateWords =
    /ДАТА|ОТ(?![А-Яа-яЁёA-Za-z])|DATE|DATUM|FECHA|日期|ЧЕК|RECEIPT|BELEG|TICKET/iu;
  const patterns: RegExp[] = [
    /(?<!\d)(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})(?!\d)/gu,
    /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/gu,
    /(?<!\d)(\d{4})年(\d{1,2})月(\d{1,2})日/gu,
  ];
  const todayNum = dayNumber(today);
  let best: { date: string; priority: number; order: number } | null = null;
  let order = 0;
  for (const line of lines) {
    const priority = dateWords.test(line) ? 2 : 1;
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      for (const match of line.matchAll(pattern)) {
        order += 1;
        let year: number;
        let month: number;
        let day: number;
        if (match[1].length === 4) {
          year = Number(match[1]);
          month = Number(match[2]);
          day = Number(match[3]);
        } else {
          day = Number(match[1]);
          month = Number(match[2]);
          year = Number(match[3]);
          if (year < 100) year += 2000;
          if (day > 12 && month <= 12) {
            // уже день-месяц
          } else if (month > 12 && day <= 12) {
            [day, month] = [month, day];
          }
        }
        if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) continue;
        const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const check = new Date(`${date}T12:00:00Z`);
        if (
          check.getUTCFullYear() !== year ||
          check.getUTCMonth() !== month - 1 ||
          check.getUTCDate() !== day
        ) {
          continue;
        }
        const age = todayNum - dayNumber(date);
        if (age < -1 || age > 540) continue;
        if (!best || priority > best.priority || (priority === best.priority && order < best.order)) {
          best = { date, priority, order };
        }
      }
    }
  }
  return best ? { date: best.date, recognized: true } : { date: today, recognized: false };
}

export function parseReceipt(input: string, today: string): ParsedReceipt {
  const text = normalizeText(String(input ?? ''));
  const lines = splitLines(text);
  const short = text.replace(/\s+/g, '').length;
  const piiCounts = short ? scanPii(text) : {};
  const empty: ParsedReceipt = {
    category: null,
    subtype: null,
    amount: null,
    quantity: null,
    date: today,
    dateRecognized: false,
    notes: ['manual'],
    piiCounts,
    source: 'unknown',
  };
  if (short < 12) return empty;

  const dateResult = findDateInLines(lines, today);
  const fuel = FUEL_RE.test(text);
  const utility = UTILITY_RE.test(text);
  const product = PRODUCT_RE.test(text);
  let source: ParsedReceipt['source'] = 'unknown';
  let category: CategoryId | null = null;
  let subtype: SubtypeId | null = null;
  let unit: Unit | null = null;
  const notes: ParserNote[] = [];

  if (fuel && !utility) {
    source = 'fuel';
    category = 'fuel';
    subtype = pickFuelSubtype(lines, text);
    if (!subtype) {
      return {
        ...empty,
        date: dateResult.date,
        dateRecognized: dateResult.recognized,
        source: 'fuel',
        category: 'fuel',
      };
    }
    unit = SUBTYPES[subtype].unit;
  } else if (utility) {
    source = 'utilities';
    category = 'utilities';
    subtype = pickUtilitySubtype(text);
    unit = SUBTYPES[subtype].unit;
  } else if (product) {
    source = 'products';
    category = 'products';
    subtype = /АПТЕК|PHARMAC|FARMAC|药房/iu.test(text) ? 'pharmacy' : 'groceries';
    unit = 'receipt';
  } else if (fuel && utility) {
    // Платёжка с упоминанием топлива маловероятна, но приоритет у ЖКХ.
    source = 'utilities';
    category = 'utilities';
    subtype = pickUtilitySubtype(text);
    unit = SUBTYPES[subtype].unit;
  }

  let amount: number | null = findTotal(lines);
  let quantity: number | null = null;
  const triplet = category === 'fuel' && subtype ? findFuelTriplet(lines, subtype) : null;
  const unitPrice = category === 'fuel' && subtype ? findFuelUnitPrice(lines, subtype) : null;
  const fuelPrice = unitPrice ?? triplet?.unitPrice ?? null;

  if (category === 'fuel') {
    quantity = findLitres(lines) ?? triplet?.quantity ?? null;
    if (amount === null && triplet?.amount != null) amount = round(triplet.amount, 2);
    if (amount === null && fuelPrice != null && quantity != null) {
      amount = round(fuelPrice * quantity, 2);
      notes.push('estimatedTotal');
    }
    if (quantity === null && amount != null && fuelPrice != null) {
      const computed = amount / fuelPrice;
      if (computed >= 0.5 && computed <= 500) {
        quantity = round(computed, 3);
        notes.push('estimatedQuantity');
      }
    }
    if (amount != null && quantity != null && fuelPrice != null) {
      const difference = Math.abs(amount - fuelPrice * quantity);
      if (difference > Math.max(1, amount * 0.005)) notes.push('discount');
    }
    if (quantity === null) notes.push('noQuantity');
  } else if (category === 'utilities' && subtype) {
    if (subtype === 'utilities_total') {
      quantity = findQuantity(
        lines,
        /(\d+(?:[.,]\d+)?)\s*(?:м²|м2|м\^2|кв\.?\s*м|sq\.?\s*m|平方米)/giu,
        QUANTITY_RANGES.m2,
        /ПЛОЩАД|ОБЩАЯ|ПЛОЩАДЬ|FLÄCHE|FLAECHE|SUPERFICIE|SURFACE|面积/iu,
      );
    } else if (subtype === 'electricity') {
      quantity = findQuantity(
        lines,
        /(\d+(?:[.,]\d+)?)\s*(?:кВт\s*[·.]?\s*ч(?![А-Яа-яЁёA-Za-z])|кВтч|kWh|квт(?![А-Яа-яЁёA-Za-z])|千瓦时)/giu,
        QUANTITY_RANGES.kwh,
        /ЭЛЕКТРО|КВТ|STROM|ELECTRIC|ÉLECTRIC|电/iu,
      );
    } else if (subtype === 'heating') {
      quantity = findQuantity(
        lines,
        /(\d+(?:[.,]\d+)?)\s*(?:Гкал|Gcal|гкал)/giu,
        QUANTITY_RANGES.gcal,
        /ОТОП|ТЕПЛ|HEIZ|CALEFAC|CHAUFF|Гкал|Gcal/iu,
      );
    } else {
      quantity = findQuantity(
        lines,
        /(\d+(?:[.,]\d+)?)\s*(?:м³|м3|куб\.?\s*м|кубометр\w*|m³|m3|cubic)/giu,
        QUANTITY_RANGES.m3,
        /ВОДА|ВОДЫ|ГВС|ХВС|WASSER|AGUA|EAU|吨|立方/iu,
      );
    }
    if (quantity === null) notes.push('noQuantity');
  } else if (category === 'products') {
    quantity = 1;
  }

  if (category === null) notes.push('manual');
  if (amount != null) amount = round(amount, 2);
  if (quantity != null) quantity = round(quantity, 3);

  return {
    category,
    subtype,
    amount,
    quantity,
    date: dateResult.date,
    dateRecognized: dateResult.recognized,
    notes: [...new Set(notes)],
    piiCounts,
    source,
  };
}
