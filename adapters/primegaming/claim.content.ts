import { sendMessage } from '@/core/messaging.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import type { RedemptionStore } from '@/core/storage.ts';
import { redeemUrlFor } from './api.ts';

/** Codes look like XXXX-XXXX-XXXX (letters/digits, at least one digit). */
export const CODE_PATTERN = /\b(?=[A-Z0-9-]*\d)[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){1,4}\b/g;

export function extractCode(text: string): string | null {
  const matches = text.match(CODE_PATTERN);
  return matches && matches.length > 0 ? matches[0] : null;
}

/** Find the offer card containing the title (smallest element that also has a button). */
export function findOfferCard(doc: Document, title: string): Element | null {
  const needle = title.trim().toLowerCase();
  const candidates = Array.from(doc.querySelectorAll('article, li, [role="listitem"], [class*="offer"], [data-testid*="offer"], div'));
  let best: Element | null = null;
  let bestSize = Infinity;
  for (const el of candidates) {
    const text = (el.textContent ?? '').toLowerCase();
    if (!text.includes(needle)) continue;
    if (text.length > 2500) continue;
    if (!el.querySelector('button, [role="button"], a.button')) continue;
    if (text.length < bestSize) {
      best = el;
      bestSize = text.length;
    }
  }
  return best;
}

export function findClaimButton(card: Element): HTMLElement | null {
  const buttons = Array.from(card.querySelectorAll('button, [role="button"], a.button, a[role="button"]'));
  for (const b of buttons) {
    const label = (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!label) continue;
    if (label.includes('claimed') || label.includes('in library') || label.includes('owned')) continue;
    if (b.hasAttribute('disabled') || b.getAttribute('aria-disabled') === 'true') continue;
    if (/get game|get it|claim|add to library|redeem|get offer/.test(label)) return b as HTMLElement;
  }
  return null;
}

export function findDialogCode(doc: Document): string | null {
  const dialogs = Array.from(doc.querySelectorAll('[role="dialog"], [class*="modal"], [class*="dialog"], [data-testid*="modal"]'));
  for (const d of dialogs) {
    const style = doc.defaultView?.getComputedStyle ? doc.defaultView.getComputedStyle(d) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) continue;
    if (d.getAttribute('aria-hidden') === 'true') continue;
    // Read short text pieces one by one so adjacent elements are not glued into one token.
    const pieces = [d, ...Array.from(d.querySelectorAll('code, strong, b, span, p, div, h1, h2, h3, h4, li'))]
      .map((el) => ({ el, text: (el.textContent ?? '').trim() }))
      .filter((p) => p.text.length > 0 && p.text.length <= 160)
      .sort((a, b) => a.text.length - b.text.length);
    for (const { text } of pieces) {
      const code = extractCode(text);
      if (code) return code;
    }
  }
  return null;
}

export function readPrimeLoginState(doc: Document): boolean | null {
  if (doc.querySelector('a[href*="/ap/signin"], #nav-link-accountList a[href*="signin"], [data-testid="sign-in"]')) return false;
  if (doc.querySelector('#nav-link-accountList, [data-testid="account-menu"]')) return true;
  return null;
}

export async function claimPrimePage(ctx: ContentCtx, doc: Document = document): Promise<ClaimOutcome> {
  const title = ctx.game?.title ?? '';
  if (!title) return { kind: 'failed', note: 'No Prime offer title to claim' };
  const externalStore = (ctx.game?.extra?.externalStore as RedemptionStore | null) ?? null;

  const deadline = ctx.now() + 120_000;
  let clicked = false;
  let card: Element | null = null;

  while (ctx.now() < deadline) {
    card = findOfferCard(doc, title);
    if (!card) {
      await ctx.sleep(1000);
      continue;
    }
    const cardText = (card.textContent ?? '').toLowerCase();
    if (/\bclaimed\b|in library/.test(cardText) && !findClaimButton(card)) return { kind: 'already-owned' };

    if (!clicked) {
      const button = findClaimButton(card);
      if (button) {
        button.click();
        clicked = true;
      }
    } else {
      // External offers reveal a code in a dialog.
      const code = findDialogCode(doc);
      if (code) {
        const store: RedemptionStore = externalStore ?? 'other';
        const url = redeemUrlFor(store, code);
        await sendMessage({
          target: 'background',
          action: 'redeemCode',
          data: { title, store, code, url, gameKey: ctx.game?.key ?? '' },
        });
        return { kind: 'claimed' };
      }
      if (/\bclaimed\b|in library|success/.test((card.textContent ?? '').toLowerCase()) && !externalStore) {
        return { kind: 'claimed' };
      }
    }
    await ctx.sleep(1000);
  }

  if (!card) return { kind: 'store-changed', note: `Prime offer "${title}" was not found on the claims page` };
  if (clicked) return { kind: 'claimed' };
  return { kind: 'failed', note: 'No claim button was found for the Prime offer' };
}
