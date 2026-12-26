import Tesseract from 'tesseract.js';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Language } from '../types';
import { parseReceipt, type ParsedReceipt } from './parser';

export const MAX_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_PDF_PAGES = 4;

export type OcrErrorCode = 'type' | 'large' | 'pdf' | 'ocr' | 'empty' | 'cancelled';

export class OcrError extends Error {
  code: OcrErrorCode;
  constructor(code: OcrErrorCode, message = code) {
    super(message);
    this.code = code;
  }
}

export interface OcrProgress {
  stage: 'prepare' | 'model' | 'recognize' | 'parsing';
  progress?: number;
  page?: number;
  pages?: number;
}

export type ProgressHandler = (progress: OcrProgress) => void;

export interface ScanResult extends ParsedReceipt {
  pages: number;
}

function hasSignal(signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted);
}

function checkSignal(signal?: AbortSignal): void {
  if (hasSignal(signal)) throw new OcrError('cancelled');
}

function tesseractLanguages(uiLang: Language): string[] {
  const extra: Record<Language, string[]> = {
    ru: ['rus', 'eng'],
    en: ['eng', 'rus'],
    de: ['deu', 'rus', 'eng'],
    es: ['spa', 'rus', 'eng'],
    fr: ['fra', 'rus', 'eng'],
    zh: ['chi_sim', 'rus', 'eng'],
  };
  return [...new Set(extra[uiLang] ?? ['rus', 'eng'])];
}

export function isAcceptedFile(file: Pick<File, 'type' | 'name'>): 'image' | 'pdf' | null {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (
    ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(type) ||
    /\.(?:jpe?g|png|webp)$/.test(name)
  ) {
    return 'image';
  }
  return null;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function prepareImage(file: File): Promise<HTMLCanvasElement> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new OcrError('type');
  }
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > 2600 ? 2600 / longest : 1;
  const canvas = makeCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new OcrError('ocr');
  }
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

async function recognizePdf(
  file: File,
  worker: Awaited<ReturnType<typeof Tesseract.createWorker>>,
  onProgress: ProgressHandler,
  signal?: AbortSignal,
): Promise<{ text: string; pages: number }> {
  let pdfjs: typeof import('pdfjs-dist');
  try {
    pdfjs = await import('pdfjs-dist');
  } catch {
    throw new OcrError('pdf');
  }
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const data = new Uint8Array(await file.arrayBuffer());
  let doc: any;
  try {
    doc = await pdfjs.getDocument({ data }).promise;
  } catch {
    throw new OcrError('pdf');
  }
  try {
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    const parts: string[] = [];
    for (let number = 1; number <= pages; number += 1) {
      checkSignal(signal);
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2.3, 2300 / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = makeCanvas(Math.round(viewport.width), Math.round(viewport.height));
      const context = canvas.getContext('2d');
      if (!context) throw new OcrError('pdf');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport, canvasContext: context }).promise;
      checkSignal(signal);
      onProgress({ stage: 'recognize', progress: 0, page: number, pages });
      const result = await worker.recognize(canvas);
      parts.push(result.data.text ?? '');
      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }
    return { text: parts.join('\n\n'), pages };
  } finally {
    try {
      await doc.destroy();
    } catch {
      // ignore cleanup failure
    }
  }
}

/**
 * OCR + разбор. Наружу возвращается только обезличенный ParsedReceipt:
 * ни фото, ни сырой текст не сохраняются и не передаются в API.
 */
export async function scanReceiptFile(
  file: File,
  uiLang: Language,
  today: string,
  onProgress: ProgressHandler = () => {},
  signal?: AbortSignal,
): Promise<ScanResult> {
  const kind = isAcceptedFile(file);
  if (!kind) throw new OcrError('type');
  if (file.size > MAX_FILE_BYTES) throw new OcrError('large');
  checkSignal(signal);

  const base = import.meta.env.BASE_URL || '/';
  const langs = tesseractLanguages(uiLang);
  let worker: Awaited<ReturnType<typeof Tesseract.createWorker>> | null = null;
  try {
    onProgress({ stage: 'prepare' });
    worker = await Tesseract.createWorker(langs, Tesseract.OEM.LSTM_ONLY, {
      workerPath: `${base}ocr/worker.min.js`,
      corePath: `${base}ocr/core`,
      langPath: `${base}ocr`,
      logger: (message) => {
        const progress = typeof message.progress === 'number' ? Math.round(message.progress * 100) : undefined;
        if (message.status === 'recognizing text') {
          onProgress({ stage: 'recognize', progress });
        } else if (progress !== undefined && progress > 0) {
          onProgress({ stage: 'model', progress });
        }
      },
    });
    checkSignal(signal);
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.AUTO,
        preserve_interword_spaces: '1',
      });
    } catch {
      // Некоторые сборки OCR не принимают эти параметры — продолжаем с настройками по умолчанию.
    }
    let text = '';
    let pages = 1;
    if (kind === 'image') {
      const canvas = await prepareImage(file);
      checkSignal(signal);
      onProgress({ stage: 'recognize', progress: 0, page: 1, pages: 1 });
      const result = await worker.recognize(canvas);
      text = result.data.text ?? '';
      canvas.width = 0;
      canvas.height = 0;
    } else {
      const result = await recognizePdf(file, worker, onProgress, signal);
      text = result.text;
      pages = result.pages;
    }
    checkSignal(signal);
    if (text.replace(/\s+/g, '').length < 12) throw new OcrError('empty');
    onProgress({ stage: 'parsing' });
    return { ...parseReceipt(text, today), pages };
  } catch (error) {
    if (error instanceof OcrError) throw error;
    throw new OcrError('ocr');
  } finally {
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // ignore
      }
    }
    onProgress({ stage: 'prepare' });
  }
}
