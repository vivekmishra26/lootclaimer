import { isStoreElementVisible as isCheckoutVisible } from '@/core/visible';
export { isCheckoutVisible };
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

const FREE_WORD_PATTERN = /^(?:free|gratis|kostenlos|gratuit|gratuito|gratuita|ücretsiz|bezpłatnie|darmowy|бесплатно|miễn phí|ฟรี|무료|無料|免费|免費|مجانا|مجانًا)$/u;
const ZERO_CURRENCY_TOKEN =
  '(?:\\p{Sc}|r\\$|usd|eur|inr|aud|cad|nzd|gbp|brl|jpy|cny|krw|try|rub|pln|mxn|chf|sek|dkk|nok|hkd|sgd|zar|aed|sar|czk|huf|ron|idr|php|vnd|twd|uah|ils|ars|clp|pen|cop|myr|thb|zł|kč|rp|rm|ft|lei)';
const ZERO_AMOUNT_PATTERN = new RegExp(
  `^(?:${ZERO_CURRENCY_TOKEN})?\\s*0+(?:[.,]0+)?\\s*(?:${ZERO_CURRENCY_TOKEN})?$`,
  'iu',
);
const RECURRING_OR_DEPOSIT_PATTERN =
  /\b(?:per\s+month|\/\s*(?:mo|month|yr|year)|auto[- ]?renew(?:s|al|ing)?|after\s+(?:your\s+)?(?:\d+[- ]day\s+)?(?:free\s+)?trial|free\s+trial|subscription(?:\s+renews)?|security\s+deposit|deposit\s+(?:of|required|due)|then\s+(?:\p{Sc}|r\$|[a-z]{1,3}\$?)\s*\d|\bthen\s+\d+(?:[.,]\d+)?\s*(?:\p{Sc}|usd|eur|gbp|\/))/iu;
const TOTAL_MARKER_EXCLUDE = /sub[-_ ]?total|discount[-_ ]?total|tax[-_ ]?total/i;
const TOTAL_MARKER_MATCH =
  /(?:^|\s|[-_])(?:(?:order|checkout|grand)[-_]?)?total(?:[-_]?(?:row|amount|value|price))?(?:$|\s)/i;

/** Only a complete, unambiguous free label or a single zero amount qualifies. */
export function parseOrderTotal(rawText: string, labels: EpicLabels = BUILTIN_LABELS): OrderTotal {
  let value = normalizeLabel(toAsciiDigits(rawText ?? '')).replace(/[٫．]/g, '.');
  const totals = [...labels.total, 'المجموع', '合计'].map(normalizeLabel).sort((a, b) => b.length - a.length);
  for (const label of totals) {
    if (value.startsWith(label) && /^[\s:：]/.test(value.slice(label.length))) {
      value = value.slice(label.length).replace(/^[\s:：]+/, '');
      break;
    }
  }
  if (FREE_WORD_PATTERN.test(value)) return 'free';
  if (/[1-9]/.test(value)) return 'priced';
  return ZERO_AMOUNT_PATTERN.test(value) ? 'free' : 'unknown';
}

export interface OrderRow {
  label: string;
  value: string;
}

export function actionPriceConflict(button: Element): Exclude<OrderTotal, 'free'> | null {
  const text = toAsciiDigits([button.getAttribute('aria-label'), button.textContent, button.getAttribute('title')].join(' '));
  if (/[1-9]/.test(text)) return 'priced';
  // A decimal digit outside the scripts we normalize is not evidence of a zero.
  return /\p{Nd}/u.test(text.replace(/0/g, '')) ? 'unknown' : null;
}

export function visibleElementText(el: Element): string {
  return Array.from(el.childNodes, node => {
    if (node.nodeType === 3) return node.textContent ?? '';
    if (node.nodeType !== 1) return '';
    const child = node as Element;
    if (/^(?:script|style|noscript|template)$/i.test(child.tagName)) return '';
    if (!isCheckoutVisible(child)) return '';
    return visibleElementText(child);
  }).join(' ');
}

export function hasRecurringOrDepositTerms(doc: Document | Element): boolean {
  const root = 'body' in doc ? doc.body : doc;
  if (!root) return false;
  return RECURRING_OR_DEPOSIT_PATTERN.test(normalizeLabel(visibleElementText(root)));
}

// Keep boundaries between the label and amount even when JSX inserts no spaces.
function rowText(el: Element): string {
  return Array.from(el.childNodes, node => {
    if (node.nodeType === 3) return node.textContent ?? '';
    if (node.nodeType !== 1 || !isCheckoutVisible(node as Element)) return '';
    return rowText(node as Element);
  }).join(' ');
}

/** Read the labeled total rows visible in the relevant checkout only. */
export function readOrderTotal(doc: Document | Element, labels: EpicLabels = BUILTIN_LABELS): OrderTotal {
  const candidates: string[] = [];
  const totalWords = labels.total.map(normalizeLabel);

  const explicit = doc.querySelectorAll(
    '[data-testid*="order-total"], [data-testid*="checkout-total"], [data-testid*="grand-total"], [data-testid*="total"], .order-total, [class*="order-total"], [class*="checkout-total"], [class*="grand-total"], [class*="TotalRow"]',
  );
  for (const el of explicit) {
    const marker = [el.getAttribute('data-testid'), el.getAttribute('class')].join(' ');
    if (TOTAL_MARKER_EXCLUDE.test(marker)) continue;
    if (!TOTAL_MARKER_MATCH.test(marker) && !/TotalRow/.test(marker)) continue;
    if (isCheckoutVisible(el)) candidates.push(rowText(el));
  }

  for (const el of doc.querySelectorAll('p, div, span, dt, dd, tr, li, th, td')) {
    const own = ownText(el);
    if (!own) continue;
    const lower = normalizeLabel(own);
    if (totalWords.some((w) => lower === w || lower.startsWith(`${w} `) || lower.startsWith(`${w}:`) || lower.startsWith(`${w}：`))) {
      if (!isCheckoutVisible(el)) continue;
      const onlyLabel = totalWords.includes(lower.replace(/[:：]$/, ''));
      const next = onlyLabel ? el.nextElementSibling : null;
      const combined = rowText(el);
      candidates.push(next && isCheckoutVisible(next) && normalizeLabel(combined) === lower
        ? own + ' ' + rowText(next) : combined);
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
