import { isStoreElementVisible } from '@/core/visible';
import { readPrimeLoginState } from './session';
export { readPrimeLoginState };
import { sendQueueMessage } from '@/core/messaging.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import type { RedemptionStore } from '@/core/storage.ts';

/**
 * Hyphenated game keys:
 * - 3–5 segments of 4–6 uppercase alphanumeric chars (allows letters-only e.g. ABCD-EFGH-IJKL).
 * - 2-segment tokens only when containing a digit (allowed strictly in dedicated code elements).
 * - 16–20 char contiguous uppercase alphanumeric keys (dedicated code elements or code context).
 */
export const CODE_PATTERN = /\b(?=[A-Z0-9-]*\d)[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,4}\b/g;
const STRICT_ALPHA_HYPHEN_CODE = /\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,4}\b/g;
const TWO_SEGMENT_CODE = /\b(?=[A-Z0-9-]*\d)[A-Z0-9]{4,6}-[A-Z0-9]{4,6}\b/g;
const CONTIGUOUS_CODE = /\b(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{16,20}\b/g;
const NON_KEY_PREFIX = /^(?:ORDER|ITEM|WIN\d*|ISBN|REF|ERR\d*|ERROR|CASE|TICKET|TXN|INV|SKU)-/i;
const CLAIM_OR_STATUS_RE = /^(?:get game|get it|claim(?: now| game)?|add to library|redeem|get offer|claimed|in (?:my )?library|already claimed)$/i;

export function extractCode(text: string, allowDedicatedContext = false): string | null {
  const candidates = [
    ...(text.match(CODE_PATTERN) ?? []),
    ...(allowDedicatedContext ? (text.match(STRICT_ALPHA_HYPHEN_CODE) ?? []) : []),
    ...(allowDedicatedContext ? (text.match(CONTIGUOUS_CODE) ?? []) : []),
    ...(allowDedicatedContext ? (text.match(TWO_SEGMENT_CODE) ?? []) : []),
  ];
  for (const match of candidates) {
    if (!NON_KEY_PREFIX.test(match)) return match;
  }
  return null;
}

/** Never use substring matches or an ancestor shared with another title. */
export function findOfferCard(doc: Document, title: string): Element | null {
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  const needle = normalize(title);
  const selector = 'h1,h2,h3,h4,[data-testid="offer-title"],.offer-title';
  if (!needle) return null;
  const matches = Array.from(doc.querySelectorAll(selector))
    .filter(el => normalize(el.textContent ?? '') === needle && isStoreElementVisible(el));
  if (matches.length !== 1) return null;
  for (let el = matches[0]!.parentElement; el && el !== doc.body; el = el.parentElement) {
    if (el.querySelectorAll(selector).length !== 1) return null;
    const hasClaimOrStatus = Array.from(el.querySelectorAll('button,[role="button"],a.button,a[role="button"],[role="status"],.claim-status'))
      .some(ctrl => isStoreElementVisible(ctrl) && CLAIM_OR_STATUS_RE.test((ctrl.getAttribute('aria-label') || ctrl.textContent || '').replace(/\s+/g, ' ').trim()));
    if (hasClaimOrStatus) return el;
  }
  return null;
}

function owned(card: Element): boolean {
  return Array.from(card.querySelectorAll('button,[role="button"],[role="status"],.claim-status'))
    .some(el => /^(?:claimed|in (?:my )?library|already claimed)$/i.test(el.textContent?.trim() ?? '') &&
      isStoreElementVisible(el));
}

export function findClaimButton(card: Element): HTMLElement | null {
  const buttons = Array.from(card.querySelectorAll('button, [role="button"], a.button, a[role="button"]'));
  let match: HTMLElement | null = null;
  for (const b of buttons) {
    if (!isStoreElementVisible(b) || b.closest('[aria-disabled=true],:disabled')) continue;
    const label = (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!label) continue;
    if (label.includes('claimed') || label.includes('in library') || label.includes('owned')) continue;
    if (b.hasAttribute('disabled') || b.getAttribute('aria-disabled') === 'true') continue;
    if (/^(?:get game|get it|claim(?: now| game)?|add to library|redeem|get offer)$/.test(label)) {
      if (match || /[0-9$€£₹]/.test(b.textContent ?? '')) return null;
      match = b as HTMLElement;
    }
  }
  return match;
}

function findCodeInDialogs(
  doc: Document,
  options: { title?: string; dedicatedOnly?: boolean; excludeCodes?: ReadonlySet<string> } = {},
): { code: string; dedicated: boolean } | null {
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
  const dialogs = Array.from(doc.querySelectorAll('[role="dialog"], [class*="modal"], [class*="dialog"], [data-testid*="modal"]'))
    .filter(el => isStoreElementVisible(el));
  const scopedDialogs = options.title && dialogs.length > 1
    ? dialogs.filter(d => normalize(d.textContent ?? '').includes(normalize(options.title!)))
    : dialogs;
  for (const d of scopedDialogs) {
    // Pass 1: dedicated code containers (<code>, <input readonly>, <textarea readonly>, [data-testid*="code"]).
    const dedicatedInputs = Array.from(d.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[readonly], textarea[readonly]'))
      .filter(el => isStoreElementVisible(el));
    for (const input of dedicatedInputs) {
      const code = extractCode(input.value.trim(), true);
      if (code && !options.excludeCodes?.has(code)) return { code, dedicated: true };
    }
    const dedicatedEls = Array.from(d.querySelectorAll('code, [data-testid*="code"], [class*="redeem-code"], [class*="claim-code"]'))
      .filter(el => !el.children.length && isStoreElementVisible(el));
    for (const el of dedicatedEls) {
      const text = (el.textContent ?? '').trim();
      if (!text || text.length > 160) continue;
      const code = extractCode(text, true);
      if (code && !options.excludeCodes?.has(code)) return { code, dedicated: true };
    }
    if (options.dedicatedOnly) continue;
    // Pass 2: short visible leaf elements, avoiding unrelated error/support/order tokens.
    const hasCodeContext = /\b(?:redeem|copy|code|key|voucher)\b/i.test(d.textContent ?? '');
    const pieces = [d, ...Array.from(d.querySelectorAll('strong, b, span, p, div, h1, h2, h3, h4, li'))]
      .map((el) => ({ el, text: (el.textContent ?? '').trim() }))
      .filter((p) => p.text.length > 0 && p.text.length <= 160)
      .sort((a, b) => a.text.length - b.text.length);
    for (const { el, text } of pieces) {
      if (el.children.length || !isStoreElementVisible(el)) continue;
      if (/\b(?:support|error|order|ticket|invoice|reference|ref)\b/i.test(text)) continue;
      const code = extractCode(text, hasCodeContext && /^[A-Z0-9-]+$/.test(text));
      if (code && !options.excludeCodes?.has(code)) return { code, dedicated: false };
    }
  }
  return null;
}

export function findDialogCode(doc: Document, title?: string): string | null {
  return findCodeInDialogs(doc, { title })?.code ?? null;
}

function collectDialogCodes(doc: Document): Set<string> {
  const seen = new Set<string>();
  const dialogs = Array.from(doc.querySelectorAll('[role="dialog"], [class*="modal"], [class*="dialog"], [data-testid*="modal"]'))
    .filter(el => isStoreElementVisible(el));
  for (const d of dialogs) {
    for (const input of d.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[readonly], textarea[readonly]')) {
      if (!isStoreElementVisible(input)) continue;
      const code = extractCode(input.value.trim(), true);
      if (code) seen.add(code);
    }
    for (const el of d.querySelectorAll('code, strong, b, span, p, div, h1, h2, h3, h4, li, [data-testid*="code"], [class*="redeem-code"], [class*="claim-code"]')) {
      if (el.children.length || !isStoreElementVisible(el)) continue;
      const text = (el.textContent ?? '').trim();
      if (!text || text.length > 160) continue;
      const code = extractCode(text, true);
      if (code) seen.add(code);
    }
  }
  return seen;
}

export async function claimPrimePage(ctx: ContentCtx, doc: Document = document): Promise<ClaimOutcome> {
  const title = ctx.game?.title ?? '';
  if (!title) return { kind: 'failed', note: 'No Prime offer title to claim' };
  const externalStore = (ctx.game?.extra?.externalStore as RedemptionStore | null) ?? null;

  if (ctx.game?.extra?.canClaim !== true || ctx.game.extra.unknownEligibility !== false ||
      ctx.game.extra.claimedInLuna !== false) return { kind: 'store-changed', note: 'Luna eligibility is not confirmed.' };
  const priorCodes = collectDialogCodes(doc);
  const deadline = ctx.now() + 120_000;
  let clicked = false;
  let card: Element | null = null;

  while (ctx.now() < deadline) {
    if (!clicked && readPrimeLoginState(doc) === false) return { kind: 'signed-out' };
    if (clicked) {
      const found = findCodeInDialogs(doc, {
        title,
        dedicatedOnly: !externalStore,
        excludeCodes: priorCodes,
      });
      if (found) {
        const saved = await sendQueueMessage({
          target: 'background', action: 'redeemCode',
          data: { title, store: externalStore ?? 'other', code: found.code, attempt: ctx.attempt, gameKey: ctx.game.key },
        });
        return saved.ok === true ? { kind: 'claimed' } : { kind: 'unconfirmed' };
      }
    }
    card = findOfferCard(doc, title);
    if (!card) {
      await ctx.sleep(1000);
      continue;
    }
    if (!clicked && owned(card) && !findClaimButton(card)) return { kind: 'already-owned' };

    if (!clicked) {
      const button = findClaimButton(card);
      if (button) {
        button.click();
        clicked = true;
      }
    } else {
      if (!externalStore && owned(card)) return { kind: 'claimed' };
    }
    await ctx.sleep(1000);
  }

  if (clicked) return { kind: 'unconfirmed' };
  if (!card) return { kind: 'store-changed', note: `Prime offer "${title}" was not found on the claims page` };
  return { kind: 'failed', note: 'No claim button was found for the Prime offer' };
}
