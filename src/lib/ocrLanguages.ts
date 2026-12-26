import { getCountry } from './catalog';

export const OCR_LANGUAGES = [
  { id: 'eng', label: 'English' },
  { id: 'rus', label: 'Русский' },
  { id: 'chi_sim', label: '简体中文' },
  { id: 'chi_tra', label: '繁體中文' },
  { id: 'spa', label: 'Español' },
  { id: 'deu', label: 'Deutsch' },
  { id: 'fra', label: 'Français' },
  { id: 'ita', label: 'Italiano' },
  { id: 'por', label: 'Português' },
  { id: 'jpn', label: '日本語' },
  { id: 'kor', label: '한국어' },
  { id: 'ara', label: 'العربية' },
  { id: 'hin', label: 'हिन्दी' },
  { id: 'tur', label: 'Türkçe' },
  { id: 'ind', label: 'Bahasa Indonesia' },
] as const;

export type OcrLanguageId = (typeof OCR_LANGUAGES)[number]['id'];

const CODES = new Set<string>(OCR_LANGUAGES.map((language) => language.id));

export function isOcrLanguage(value: string): value is OcrLanguageId {
  return CODES.has(value);
}

/**
 * «Авто» = языки страны, где находится выбранный город, плюс английский.
 * Ручной выбор = выбранный язык документа плюс английский (кроме самого английского).
 */
export function resolveOcrLanguages(countryId: string, docLang: string): string[] {
  if (docLang !== 'auto' && isOcrLanguage(docLang)) {
    return docLang === 'eng' ? ['eng'] : ['eng', docLang];
  }
  const country = getCountry(countryId);
  return [...new Set(['eng', ...country.ocr])];
}
