import { BUILTIN_LABELS, normalizeLabel, type EpicLabels } from './labels.ts';

export type OrderTotal = 'free' | 'priced' | 'unknown';

const DIGIT_ZERO = 0x0660; // Arabic-Indic
const EXTENDED_ZERO = 0x06f0; // Extended Arabic-Indic (Persian, Urdu)
const DEVANAGARI_ZERO = 0x0966;
const BENGALI_ZERO = 0x09e6;
const THAI_ZERO = 0x0e50;
const FULLWIDTH_ZERO = 0xff10;

/** Convert non-Latin decimal digits to ASCII digits. */
export function toAsciiDigits(input: string): string {
  return input.replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\u09e6-\u09ef\u0e50-\u0e59\uff10-\uff19]/g, (ch) => {
    const code = ch.codePointAt(0)!;
    if (code >= DIGIT_ZERO && code <= DIGIT_ZERO + 9) return String(code - DIGIT_ZERO);
    if (code >= EXTENDED_ZERO && code <= EXTENDED_ZERO + 9) return String(code - EXTENDED_ZERO);
    if (code >= DEVANAGARI_ZERO && code <= DEVANAGARI_ZERO + 9) return String(code - DEVANAGARI_ZERO);
    if (code >= BENGALI_ZERO && code <= BENGALI_ZERO + 9) return String(code - BENGALI_ZERO);
    if (code >= THAI_ZERO && code <= THAI_ZERO + 9) return String(code - THAI_ZERO);
    if (code >= FULLWIDTH_ZERO && code <= FULLWIDTH_ZERO + 9) return String(code - FULLWIDTH_ZERO);
    return ch;
  });
}

const FREE_WORD_PATTERN = /\b(free|gratis|kostenlos|gratuit|gratuito|gratuita|gratis|donghun|ücretsiz|bezpłatn\w*|darmow\w*|бесплатн\w*|miễn phí|ฟรี)\b|무료|無料|免费|免費|مجان/;

/** Parse the order-total area text into free / priced / unknown. Anything unclear is not free. */
export function parseOrderTotal(rawText: string, labels: EpicLabels = BUILTIN_LABELS): OrderTotal {
  const text = toAsciiDigits(String(rawText ?? '')).replace(/\u00a0/g, ' ');
  if (!text.trim()) return 'unknown';

  // Amount candidates: numbers with an optional decimal part and optional thousands separators.
  const amounts: number[] = [];
  const amountRe = /\d+(?:[.,]\d+)*/g;
  let match: RegExpExecArray | null;
  while ((match = amountRe.exec(text)) !== null) {
    // Skip percentage values such as "-100%".
    const after = text.slice(match.index + match[0].length).trimStart();
    if (after.startsWith('%')) continue;
    const raw = match[0];
    // Treat both "1,234.56" and "1.234,56" as one number.
    const cleaned = raw.replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.');
    const value = Number(cleaned);
    if (Number.isFinite(value)) amounts.push(value);
  }

  const hasFreeWord =
    FREE_WORD_PATTERN.test(normalizeLabel(text)) || labels.total.some((t) => normalizeLabel(text) === t && false);

  if (amounts.length === 0) {
    return hasFreeWord ? 'free' : 'unknown';
  }
  if (amounts.every((n) => n === 0)) return 'free';
  return 'priced';
}

export interface OrderRow {
  label: string;
  value: string;
}

/** Read the labeled total rows visible in a checkout document. */
export function readOrderTotal(doc: Document, labels: EpicLabels = BUILTIN_LABELS): OrderTotal {
  const candidates: string[] = [];
  const totalWords = labels.total.map(normalizeLabel);

  const explicit = doc.querySelectorAll('[data-testid*="order-total"], [data-testid*="total"], .order-total, [class*="order-total"]');
  for (const el of explicit) candidates.push(el.textContent ?? '');

  for (const el of doc.querySelectorAll('p, div, span, dt, dd, tr, li')) {
    const own = ownText(el);
    if (!own) continue;
    const lower = normalizeLabel(own);
    if (totalWords.some((w) => lower === w || lower.startsWith(`${w} `) || lower.startsWith(`${w}:`))) {
      const next = el.nextElementSibling;
      candidates.push(next ? `${own} ${next.textContent ?? ''}` : (el.textContent ?? ''));
    }
  }

  if (candidates.length === 0) return 'unknown';
  // Every found total must agree that the order is free.
  let sawUnknown = false;
  for (const text of candidates) {
    const result = parseOrderTotal(text, labels);
    if (result === 'priced') return 'priced';
    if (result === 'unknown') sawUnknown = true;
  }
  return sawUnknown ? 'unknown' : 'free';
}

function ownText(el: Element): string {
  let out = '';
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3) out += node.textContent ?? '';
  }
  return normalizeLabel(out);
}
