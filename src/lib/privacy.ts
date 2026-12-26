export const PII_KINDS = ['email', 'phone', 'card', 'apartment', 'account', 'name'] as const;
export type PiiKind = (typeof PII_KINDS)[number];

const PII_PATTERNS: Array<{ kind: PiiKind; re: RegExp }> = [
  { kind: 'email', re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu },
  { kind: 'phone', re: /(?<!\d[ \t()\-]*)(?:\+?\d[ \t()\-]*){10,12}(?![ \t()\-]*\d)/gu },
  { kind: 'apartment', re: /(?<![А-Яа-яЁёA-Za-z])(?:кв\.?|квартира|апартаменты|подъезд|офис|помещение)\s*[№#]?\s*\d+/giu },
  { kind: 'card', re: /\b(?:\d[ -]?){13,19}\b/gu },
  {
    kind: 'account',
    re: /(?<![А-Яа-яЁёA-Za-z])(?:л\/с|лицевой\s+сч[её]т|сч[её]т|р\/с|бик|инн|снилс|киас)\s*[№#:]?\s*\d{5,}/giu,
  },
  {
    kind: 'name',
    re: /(?<![А-Яа-яЁёA-Za-z])(?:ФИО|фио|плательщик|покупатель|владелец|собственник)\s*:?\s*[А-ЯЁA-Z][а-яёa-z]+\s+[А-ЯЁA-Z][а-яёa-z]+(?![А-Яа-яЁёA-Za-z])/giu,
  },
];

export function scanPii(text: string): Partial<Record<PiiKind, number>> {
  const counts: Partial<Record<PiiKind, number>> = {};
  for (const { kind, re } of PII_PATTERNS) {
    const matches = String(text).match(re);
    if (matches?.length) counts[kind] = matches.length;
  }
  return counts;
}

export function findPiiKinds(text: string): PiiKind[] {
  return Object.keys(scanPii(text)) as PiiKind[];
}

export function containsPii(text: string): boolean {
  return findPiiKinds(text).length > 0;
}

export function normalizeAddressClient(address: string): string {
  return address.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/ё/gi, 'е');
}

export function validateAddressClient(address: string): { ok: true; value: string } | { ok: false; reason: 'empty' | 'pii' } {
  const value = normalizeAddressClient(address);
  if (value.length < 3) return { ok: false, reason: 'empty' };
  if (/[\u0000-\u001f\u007f]/.test(address)) return { ok: false, reason: 'empty' };
  if (containsPii(value)) return { ok: false, reason: 'pii' };
  return { ok: true, value };
}

export function redactionSummary(
  counts: Partial<Record<PiiKind, number>>,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  const items = PII_KINDS.filter((kind) => (counts[kind] ?? 0) > 0).map((kind) =>
    t(`review.pii.${kind}`, { n: counts[kind] ?? 0 }),
  );
  return items.join(', ');
}
