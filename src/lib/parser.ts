import type { CategoryId, SubtypeId, Unit } from '../types';
import { AMOUNT_RANGE, QUANTITY_RANGES, SUBTYPES } from './catalog';
import { scanPii, type PiiKind } from './privacy';

export type ParserNote =
  | 'discount'
  | 'estimatedQuantity'
  | 'estimatedTotal'
  | 'noQuantity'
  | 'combined'
  | 'manual';

export interface ParsedReceipt {
  category: CategoryId | null;
  subtype: SubtypeId | null;
  amount: number | null;
  quantity: number | null;
  residents: number | null;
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
    .replace(/\r/g, '\n')
    // Tesseract вставляет пробелы между иероглифами и цифрами: «合 計 6 800 円» → «合計6800円».
    .replace(/(?<=[\u2E80-\u9FFF\uF900-\uFAFF])[ \t\u3000]+(?=[\u2E80-\u9FFF\uF900-\uFAFF\d])/g, '')
    .replace(/(?<=\d)[ \t\u3000]+(?=[\u2E80-\u9FFF\uF900-\uFAFF])/g, '')
    .replace(/[|¦]/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[₽]/g, ' ₽ ');
}

function splitLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

const FUEL_RE =
  /АЗС|А[ИI]\s*[- ]?\s*(?:92|95|98)(?!\d)|БЕНЗИН|ДИЗЕЛ|(?<![А-Яа-яЁёA-Za-z])ДТ(?![А-Яа-яЁёA-Za-z])|ТОПЛИВ|ПРОПАН|(?<![А-Яа-яЁёA-Za-z])МЕТАН(?![А-Яа-яЁёA-Za-z])|\bLPG\b|\bCNG\b|PETROL|GASOLINE|DIESEL|BENZIN|GASOLINA|GASOIL|GASOLIO|BENZINA|BENCINA|BENSIN|BENZİN|MOTORIN|MAZOT|CARBURANT|CARBURANTE|YAKIT|AKARYAKIT|PERTAMAX|PERTALITE|\bBBM\b|ガソリン|軽油|給油|휘발유|경유|주유|بنزين|ديزل|وقود|पेट्रोल|डीज़ल|डीजल|ईंधन|汽油|柴油|燃油|UNLEADED|\bUNLD\b|\bGALLONS?\b|FUEL\s+TOTAL/iu;
const UTILITY_RE =
  /ЖКХ|КВИТАНЦ|ЕПД|ПЛАТЕЖН\w*\s+ДОКУМЕНТ|СОДЕРЖАНИЕ\s+ЖИЛ|ОТОПЛЕН|ГОРЯЧАЯ\s+ВОДА|ХОЛОДНАЯ\s+ВОДА|(?<![А-Яа-яЁёA-Za-z])ГВС(?![А-Яа-яЁёA-Za-z])|(?<![А-Яа-яЁёA-Za-z])ХВС(?![А-Яа-яЁёA-Za-z])|ЭЛЕКТРОЭНЕРГ|ЭЛЕКТРОСНАБЖ|ВОДООТВЕД|КАПИТАЛЬН\w*\s+РЕМОНТ|NEBENKOSTEN|HEIZUNG|WARMWASSER|KALTWASSER|STROMRECHNUNG|CALEFACCI|AGUA\s+CALIENTE|AGUA\s+FRIA|ELECTRICIDAD|CHAUFFAGE|EAU\s+CHAUDE?|EAU\s+FROIDE|ÉLECTRICITÉ|ELECTRICITE|水电|物业费|供暖|电费|燃气费|電気|ガス|水道|公共料金|전기|가스|수도|공과금|كهرباء|ماء|غاز|فاتورة|बिजली|पानी|बिल|ELEKTRİK|DOĞALGAZ|SU\s+FATURASI|LISTRIK|TAGIHAN|ENERGIA|CONTA|FATURA|BOLLETTA|UTENZE|ENEL|ACQUEDOTTO|LUCE|GAS\s+METANO|RISCALDAMENTO|ÁGUA|LUZ|CONTA\s+DE|ENERGIA\s+ELÉTRICA/iu;
const PRODUCT_RE =
  /ПРОДУКТ|СУПЕРМАРКЕТ|МАГАЗИН|АПТЕК|GROCERY|SUPERMARKET|PHARMACY|LEBENSMITTEL|SUPERMARKT|APOTHEKE|SUPERMERCADO|FARMACIA|SUPERMARCHÉ|PHARMACIE|SUPERMERCATO|MERCATO|\bMARKET\b|\bMERCADO\b|MINIMARKET|SWALAYAN|\bPASAR\b|BOUTIQUE|BOULANGERIE|超市|药房|食品|スーパー|コンビニ|슈퍼|마트|سوبرماركت|بقالة|दुकान|सुपरमार्केट|\bMARKET\b|SÜPERMARKET/iu;

const FUEL_GRADE_WORD =
  'БЕНЗИН|PETROL|GASOLINE|BENZIN|BENZINA|BENCINA|BENSIN|BENZİN|GASOLINA|ESSENCE|CARBURANTE|COMBUSTIBLE|汽油|ガソリン';

/** Марка топлива: слово до/после числа (включая китайский порядок «95号汽油»). */
function fuelGradePattern(grade: 92 | 95 | 98, extra = ''): RegExp {
  const extraPart = extra ? `|${extra}` : '';
  return new RegExp(
    `А[ИI]\\s*[- ]?\\s*${grade}(?!\\d)|(?:AI|AИ)\\s*[- ]?\\s*${grade}(?!\\d)|(?:${FUEL_GRADE_WORD})[^\\n]{0,24}${grade}(?!\\d)|(?<!\\d)${grade}(?:号)?[^\\n]{0,18}(?:${FUEL_GRADE_WORD})${extraPart}`,
    'iu',
  );
}

const FUEL_SUBTYPE_PATTERNS: Array<[SubtypeId, RegExp]> = [
  ['ai98', fuelGradePattern(98, 'ハイオク|高級ガソリン|고급\\s*휘발유|PERTAMAX\\s*TURBO|SHELL\\s*V-?POWER')],
  ['ai95', fuelGradePattern(95, '휘발유|UNLEADED|\\bUNLD\\b|\\bREGULAR\\b')],
  ['ai92', fuelGradePattern(92, 'レギュラー|일반\\s*휘발유|PERTALITE|PERTAMAX(?!\\s*TURBO)')],
  ['diesel', /(?<![А-Яа-яЁёA-Za-z])ДТ(?![А-Яа-яЁёA-Za-z])|ДИЗЕЛ|DIESEL|DISEL|GASOIL|GASOLIO|DÍZEL|DIZEL|MOTORIN|MAZOT|軽油|경유|डीज़ल|डीजल|ديزل|(?<![A-Za-z])SOLAR(?![A-Za-z])/iu],
  ['gas', /(?<![А-Яа-яЁёA-Za-z])ГАЗ(?![А-Яа-яЁёA-Za-z])|ПРОПАН|(?<![А-Яа-яЁёA-Za-z])МЕТАН(?![А-Яа-яЁёA-Za-z])|\bLPG\b|\bCNG\b|PROPANE|BUTANE|PROPANO|BUTANO|\bGPL\b|液化气|天然气|プロパン|天然ガス|프로판|غاز\s+البترول|غاز\s+طبيعي|एलपीजी/iu],
];

const UTILITY_SUBTYPE_PATTERNS: Array<[SubtypeId, RegExp]> = [
  ['utility_gas', /ГАЗОСНАБЖ|ПРИРОДНЫЙ\s+ГАЗ|СЕТЕВОЙ\s+ГАЗ|ERDGAS|GASNATURALE|GAS\s+NATURAL|天然气|都市ガス|도시가스/iu],
  ['garbage', /ТКО(?![А-Яа-яЁёA-Za-z])|ТВ[ЕЁ]РДЫЕ\s+КОММУНАЛЬНЫЕ|МУСОР|ВЫВОЗ\s+ОТХОДОВ|M[ÜU]LL|BASURA|ORDURES|垃圾|ゴミ|쓰레기/iu],
  ['common', /ОБЩЕДОМОВ|СОДЕРЖАНИЕ\s+ОБЩЕГО\s+ИМУЩЕСТВА|(?<![А-Яа-яЁёA-Za-z])ОДН(?![А-Яа-яЁёA-Za-z])|Hausverwaltung|GASTOS\s+COMUNES|CHARGES\s+COMMUNES|公摊|共益費|공용관리비/iu],
  ['wastewater', /ВОДООТВЕДЕН|КАНАЛИЗАЦ|WASSERABWASSER|ALCANTARILLADO|ASSAINISSEMENT|SEWER|污水|下水道|하수도/iu],
  ['internet', /ИНТЕРНЕТ|INTERNET|宽带|インターネット|인터넷/iu],
  ['capital_repair', /КАПИТАЛЬНЫЙ\s+РЕМОНТ|КАПРЕМОНТ|CAPITAL\s+REPAIR|R[ÜU]CKSTELLUNG|CAPITAL\s+REPARACION|R[ÉE]NOVATION|维修基金|大修積立|장기수선/iu],
  ['heating', /ОТОПЛЕН|ТЕПЛОСНАБЖ|HEIZUNG|HEIZKOSTEN|CALEFACCI|CHAUFFAGE|供暖|暖房|난방|تدفئة|हीटिंग|ISITMA|DOĞALGAZ|PEMANASAN|AQUECIMENTO|RISCALDAMENTO|CALDAIA/iu],
  ['hot_water', /ГОРЯЧАЯ\s+ВОДА|(?<![А-Яа-яЁёA-Za-z])ГВС(?![А-Яа-яЁёA-Za-z])|WARMWASSER|AGUA\s+CALIENTE|EAU\s+CHAUDE?|热水|給湯|温水|온수|ماء\s+ساخن|गरम\s+पानी|SICAK\s+SU|AIR\s+PANAS|ÁGUA\s+QUENTE|ACQUA\s+CALDA/iu],
  ['cold_water', /ХОЛОДНАЯ\s+ВОДА|(?<![А-Яа-яЁёA-Za-z])ХВС(?![А-Яа-яЁёA-Za-z])|KALTWASSER|AGUA\s+FRIA|EAU\s+FROIDE|冷水|水道|上水|수도|ماء\s+بارد|ठंडा\s+पानी|SOĞUK\s+SU|AIR\s+DINGIN|ÁGUA\s+FRIA|ACQUA\s+FREDDA/iu],
  [
    'electricity',
    /ЭЛЕКТРОЭНЕРГ|ЭЛЕКТРОСНАБЖ|(?<![А-Яа-яЁёA-Za-z])КВТ\s*[·.]?\s*Ч(?![А-Яа-яЁёA-Za-z])|STROMRECHNUNG|ELECTRICIDAD|ÉLECTRICITÉ|ELECTRICITE|电费|电能|電気|전기|كهرباء|बिजली|ELEKTRİK|LISTRIK|ENERGIA\s+ELÉTRICA|ENERGIA\s+ELETTRICA|ELETTRICITÀ|LUCE|\bELETTRICITÀ\b/iu,
  ],
];

function findTotal(lines: string[]): number | null {
  const labels: Array<{ re: RegExp; score: number }> = [
    {
      re: /ИТОГО\s*К\s*ОПЛАТЕ|ВСЕГО\s*К\s*ОПЛАТЕ|К\s*ОПЛАТЕ|TOTAL\s*DUE|AMOUNT\s*DUE|GRAND\s*TOTAL|ZU\s*ZAHLEN|À\s*PAYER|A\s*PAYER|合计|总计|应付|合計|お会計|請求額|합계|총액|결제금액|الإجمالي|المجموع|कुल\s+राशि|TOPLAM|JUMLAH\s+TOTAL/iu,
      score: 3,
    },
    {
      re: /(?<![А-ЯЁA-Z])(?:ИТОГО|ВСЕГО|TOTAL|TOTALE|GESAMT|SUMME|IMPORTE\s+TOTAL|TOPLAM|TUTAR|JUMLAH|合計|합계|총액|الإجمالي|कुल)(?![А-ЯЁA-Z])/iu,
      score: 2,
    },
    { re: /СУММА|SUMME|IMPORTE|MONTANT|金额|VALOR\s+TOTAL|QUANTIA|AMOUNT|BEDRAG/iu, score: 1 },
  ];
  let best: { score: number; value: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const { re, score } of labels) {
      const match = re.exec(line);
      if (!match) continue;
      const tail = line.slice(match.index + match[0].length);
      const inTail = extractNumbers(tail);
      let candidates = (inTail.length ? inTail : extractNumbers(line)).filter(
        (value) => value > 0 && value >= AMOUNT_RANGE[0] && value <= AMOUNT_RANGE[1],
      );
      if (!candidates.length && !inTail.length && i + 1 < lines.length) {
        candidates = extractNumbers(lines[i + 1]).filter(
          (value) => value > 0 && value >= AMOUNT_RANGE[0] && value <= AMOUNT_RANGE[1],
        );
      }
      if (!candidates.length) continue;
      const value = candidates[candidates.length - 1];
      if (!best || score > best.score) {
        best = { score, value };
      }
    }
  }
  return best ? round(best.value, 2) : null;
}

function findLitres(lines: string[]): number | null {
  const re =
    /(\d+(?:[.,]\d+)?)\s*(?:л(?:итр(?:ов|а)?)?(?![А-Яа-яЁёA-Za-z])|L\b|litres?\b|liters?\b|litros?\b|litro\b|litri\b|litre\b|リットル|리터|升|لتر|लीटर|ℓ)/giu;
  let result: number | null = null;
  for (const line of lines) {
    for (const match of line.matchAll(re)) {
      const value = parseNumberToken(match[1]);
      if (value !== null && value >= 0.5 && value <= 500) result = value;
    }
  }
  if (result !== null) return round(result, 3);
  // США и часть других стран печатают объём в галлонах. Внутри храним литры.
  const gallonMatch = lines.join(' ').match(/GALLONS?[^\d]{0,40}(\d+(?:[.,]\d+)?)/iu);
  if (gallonMatch) {
    const gallons = parseNumberToken(gallonMatch[1]);
    if (gallons !== null && gallons >= 0.1 && gallons <= 150) {
      return round(gallons * 3.785411784, 3);
    }
  }
  return null;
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
  const perGallon = /GALLONS?|\$\/\s*G(?:AL)?|PER\s+GALLON/i.test(lines.join(' '));
  if (perGallon) {
    for (const line of lines) {
      const dollar = line.match(/\$\s*(\d+(?:[.,]\d+)?)/);
      if (!dollar) continue;
      const value = parseNumberToken(dollar[1]);
      if (value !== null && value >= 0.2 && value <= 20) {
        return round(value / 3.785411784, 4);
      }
    }
  }
  if (keyword) {
    for (const line of lines) {
      if (!keyword.test(line)) continue;
      const numbers = extractNumbers(line.replace(keyword, ' '));
      const candidate = numbers.find((value) => value >= 0.2 && value <= 500);
      if (candidate !== undefined) {
        return round(perGallon ? candidate / 3.785411784 : candidate, perGallon ? 4 : 2);
      }
    }
  }
  for (const line of lines) {
    const m = line.match(/(\d+(?:[.,]\d{1,2}))\s*(?:₽|руб\.?|rub|€|\$)?\s*\/\s*(?:л|l|литр|litre|liter|litro|litri|リットル|리터|升)/iu);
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
      if (value !== null && value >= range[0] && value <= range[1]) return round(value, 3);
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
      if (/\d+\s*(?:л(?![А-Яа-яЁёA-Za-z])|L\b|литр|リットル|리터|升|لتر|लीटर)/iu.test(line)) score += 2;
      if (/цена|price|preis|prix|precio|preço|prezzo|fiyat|harga|单价|単価|단가|السعر|कीमत|PRIX/iu.test(line)) score += 1;
      if (subtype === 'ai95' && /\b(?:UNLD|UNLEADED|REGULAR)\b/i.test(line)) score += 3;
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
    /ДАТА|ОТ(?![А-Яа-яЁёA-Za-z])|DATE|DATUM|DATA|FECHA|日期|日付|領収日|発行日|ЧЕК|RECEIPT|BELEG|TICKET|날짜|거래일|التاريخ|तारीख|TARİH|TANGGAL|DATA\s+DA|EMISSÃO/iu;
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
  if (best) return { date: best.date, recognized: true };
  // В платёжках период часто написан словами: «Платежный документ за декабрь 2024 года».
  const monthMatch = lines.join(' ').match(
    /(январ[а-яё]*|феврал[а-яё]*|март[а-яё]*|апрел[а-яё]*|ма[йя]|июн[а-яё]*|июл[а-яё]*|август[а-яё]*|сентябр[а-яё]*|октябр[а-яё]*|ноябр[а-яё]*|декабр[а-яё]*)\s+(\d{4})/iu,
  );
  if (monthMatch) {
    const stem = monthMatch[1].toLocaleLowerCase('ru-RU');
    const month = /^янв/.test(stem) ? 1 : /^фев/.test(stem) ? 2 : /^мар/.test(stem) ? 3 : /^апр/.test(stem) ? 4 : /^ма/.test(stem) ? 5 : /^июн/.test(stem) ? 6 : /^июл/.test(stem) ? 7 : /^авг/.test(stem) ? 8 : /^сен/.test(stem) ? 9 : /^окт/.test(stem) ? 10 : /^ноя/.test(stem) ? 11 : 12;
    const year = Number(monthMatch[2]);
    const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return { date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`, recognized: true };
  }
  return { date: today, recognized: false };
}

function findResidents(text: string): number | null {
  const patterns = [
    /(?:прожива(?:ет|ют|ющих|ющим|ющие)|зарегистрирова(?:но|ны|нных)|жител(?:ей|и)|жильц(?:ев|ы))\D{0,16}(\d{1,2})/iu,
    /(\d{1,2})\s*(?:чел\.?|человек[а-яё]*)\s*(?:прожива|зарегистр|жител|жильц)/iu,
    /(?:residents?|occupants?|tenants?|persons?|people|habitants?|bewohner|personas?|habitantes?)\D{0,16}(\d{1,2})/iu,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Number(match[1]);
    if (Number.isInteger(value) && value >= 1 && value <= 20) return value;
  }
  return null;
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
    residents: null,
    date: today,
    dateRecognized: false,
    notes: ['manual'],
    piiCounts,
    source: 'unknown',
  };
  if (short < 12) return empty;

  const dateResult = findDateInLines(lines, today);
  const residents = findResidents(text);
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
    subtype = /АПТЕК|PHARMAC|FARMAC|药房|薬局|약국|صيدلية|फार्मेसी|ECZANE|APOTEK|FARMÁCIA/iu.test(text) ? 'pharmacy' : 'groceries';
    unit = 'receipt';
  } else if (fuel && utility) {
    // Платёжка с упоминанием топлива маловероятна, но приоритет у ЖКХ.
    source = 'utilities';
    category = 'utilities';
    subtype = pickUtilitySubtype(text);
    unit = SUBTYPES[subtype].unit;
  }

  if (category === 'utilities' && UTILITY_SUBTYPE_PATTERNS.filter(([, pattern]) => pattern.test(text)).length > 1) {
    notes.push('combined');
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
    } else if (subtype === 'utility_gas' || subtype === 'wastewater' || subtype === 'garbage') {
      quantity = findQuantity(
        lines,
        /(\d+(?:[.,]\d+)?)\s*(?:м³|м3|куб\.?\s*м|кубометр\w*|m³|m3|cubic)/giu,
        QUANTITY_RANGES.m3,
        subtype === 'utility_gas' ? /ГАЗ|GAS/iu : subtype === 'garbage' ? /ТКО|МУСОР|M[ÜU]LL|WASTE/iu : /ВОДООТВЕД|КАНАЛИЗ|SEWER|ABWASSER/iu,
      );
    } else if (subtype === 'common' || subtype === 'capital_repair') {
      quantity = findQuantity(
        lines,
        /(\d+(?:[.,]\d+)?)\s*(?:м²|м2|м\^2|кв\.?\s*м|sq\.?\s*m|平方米)/giu,
        QUANTITY_RANGES.m2,
        subtype === 'capital_repair' ? /КАПИТАЛЬНЫЙ|КАПРЕМОНТ|CAPITAL\s+REPAIR|R[ÜU]CKSTELLUNG/iu : /ОБЩЕДОМОВ|ОДН|СОДЕРЖАНИЕ\s+ОБЩЕГО|COMMON/iu,
      );
    } else if (subtype === 'internet' || subtype === 'other') {
      quantity = 1;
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
    residents,
    date: dateResult.date,
    dateRecognized: dateResult.recognized,
    notes: [...new Set(notes)],
    piiCounts,
    source,
  };
}
