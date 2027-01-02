import { isStoreElementVisible } from '@/core/visible';
import { fabOwned } from './ownership';
import type { ClaimOutcome, ContentCtx } from '@/core/types';
import { storeSession } from '@/core/storeSession';
import { fabLogin } from './session';

const CHALLENGE_TITLE_RE =
  /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i;
const CHALLENGE_SELECTOR =
  '#challenge-form, #challenge-running, #cf-challenge-running, .cf_challenge_container, #challenge-stage';
const CHALLENGE_IFRAME_RE = /captcha|turnstile|arkoselabs|challenges\.cloudflare\.com/i;
const POSITIVE_PRICE_RE =
  /[$€£¥₹]\s*(?:0*[1-9]|\d+[.,]\d*[1-9])|(?:0*[1-9]|\d+[.,]\d*[1-9])\s*(?:USD|EUR|GBP|JPY|INR)\b/i;

function isFabChallenge(doc: Document): boolean {
  return CHALLENGE_TITLE_RE.test(doc.title.trim()) || Boolean(doc.querySelector(CHALLENGE_SELECTOR));
}

function hasVisibleDialog(doc: Document): boolean {
  return Array.from(doc.querySelectorAll('[role="dialog"]')).some((el) => isStoreElementVisible(el));
}

function hasVisibleChallengeFrame(doc: Document): boolean {
  return Array.from(doc.querySelectorAll('iframe')).some(
    (el) => CHALLENGE_IFRAME_RE.test(el.getAttribute('src') ?? '') && isStoreElementVisible(el),
  );
}

function visiblePanelText(root: Element, excludeStrike = false): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const value = node.textContent?.trim();
      if (value) parts.push(value);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    if (!isStoreElementVisible(el)) return;
    if (excludeStrike && el.matches('s, del, [class*="original"], [class*="strike"]')) return;
    for (const child of Array.from(el.childNodes)) walk(child);
  };
  walk(root);
  return parts.join(' ');
}

function findPurchasePanel(doc: Document): HTMLElement | null {
  return doc.querySelector<HTMLElement>('main [data-testid="listing-purchase"]') ??
    doc.querySelector<HTMLElement>('main aside');
}

export async function claimFab(ctx: ContentCtx, doc: Document): Promise<ClaimOutcome> {
  const key = ctx.game?.key;
  if (
    !key ||
    doc.location?.origin !== 'https://www.fab.com' ||
    doc.location.pathname.replace(/\/+$/, '') !== '/listings/' + key
  )
    return { kind: 'not-found' };
  if (isFabChallenge(doc)) return { kind: 'needs-user', reason: 'security-check' };

  const manual = { kind: 'needs-user', reason: 'gate' } as const;
  let apiSession: boolean | null | undefined;
  let login: boolean | null = fabLogin(doc);
  if (login !== true) {
    apiSession = await storeSession('fab');
    login = apiSession ?? login;
  }

  let panel = findPurchasePanel(doc);
  const hydrateDeadline = ctx.now() + 8_000;
  // Wait briefly for delayed Epic/Fab account controls and purchase-panel hydration.
  // Cap iterations as well as elapsed time so a stalled clock cannot spin indefinitely.
  for (
    let i = 0;
    i < 16 &&
    ctx.now() < hydrateDeadline &&
    (login === null || (login === true && !panel && !fabOwned(key, doc)));
    i++
  ) {
    if (isFabChallenge(doc)) return { kind: 'needs-user', reason: 'security-check' };
    if (hasVisibleDialog(doc) || hasVisibleChallengeFrame(doc)) {
      return login === true && fabOwned(key, doc) ? { kind: 'already-owned' } : manual;
    }
    await ctx.sleep(500);
    const pageLogin = fabLogin(doc);
    login = pageLogin === true ? true : (apiSession ?? pageLogin);
    panel = findPurchasePanel(doc);
  }

  if (isFabChallenge(doc)) return { kind: 'needs-user', reason: 'security-check' };
  if (login !== true)
    return login === false ? { kind: 'signed-out' } : manual;
  // Ownership can be read without interacting with any embedded challenge.
  if (fabOwned(key, doc)) return { kind: 'already-owned' };
  if (!panel || hasVisibleDialog(doc) || hasVisibleChallengeFrame(doc)) return manual;

  let data: Record<string, { uid?: unknown; licenses?: Array<{ priceTier?: Record<string, unknown> }> }>;
  try {
    data = JSON.parse(
      doc.querySelector('script#js-json-data-prefetched-data[type="application/json"]')?.textContent || '{}',
    );
  } catch {
    return { kind: 'store-changed', note: 'Fab listing data could not be read.' };
  }
  const asset = data['/i/listings/' + key];
  const licenses = asset?.licenses;
  if (
    asset?.uid !== key ||
    !Array.isArray(licenses) ||
    !licenses.length ||
    !licenses.every((l) => {
      const p = l?.priceTier;
      return (
        p != null &&
        typeof p.price === 'number' &&
        Number.isFinite(p.price) &&
        p.price > 0 &&
        p.discountedPrice === 0 &&
        p.effectiveDiscountPercentage === 100 &&
        Date.parse(String(p.discountStartDate ?? '')) <= ctx.now() &&
        ctx.now() < Date.parse(String(p.discountEndDate ?? ''))
      );
    })
  )
    return { kind: 'priced' };

  // Never choose a license tier on the user's behalf.
  if (
    licenses.length !== 1 ||
    panel.querySelector('select, input[type="radio"], [role="combobox"], [role="listbox"], [role="radiogroup"]')
  )
    return manual;

  const buttons = Array.from(panel.querySelectorAll<HTMLButtonElement>('button')).filter(
    (b) =>
      !b.disabled &&
      isStoreElementVisible(b) &&
      !b.closest(':disabled,[aria-disabled=true]') &&
      /^add to (my )?library$/i.test(b.textContent?.replace(/\s+/g, ' ').trim() ?? ''),
  );
  const panelText = visiblePanelText(panel);
  const priceText = visiblePanelText(panel, true);
  if (
    buttons.length !== 1 ||
    !/\bfree\b/i.test(panelText.replace(/\broyalty[- ]free\b/gi, '')) ||
    POSITIVE_PRICE_RE.test(priceText) ||
    /(?:select|choose)(?: a)? license|buy now|add to cart/i.test(panelText) ||
    panel.querySelector('input[type=checkbox]:not(:checked), [role="checkbox"][aria-checked="false"]')
  )
    return manual;

  buttons[0]!.click();
  for (let i = 0; i < 24; i++) {
    await ctx.sleep(500);
    if (isFabChallenge(doc)) return { kind: 'unconfirmed' };
    if (hasVisibleDialog(doc) || hasVisibleChallengeFrame(doc)) return manual;
    if (fabOwned(key, doc)) return { kind: 'claimed' };
  }
  return { kind: 'unconfirmed' };
}
