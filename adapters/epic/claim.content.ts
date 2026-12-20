import { EPIC_TAB_HARD_CAP, EPIC_USER_WAIT_CAP } from '@/core/constants.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import {
  BUILTIN_LABELS,
  isPaidOrderLabel,
  normalizeLabel,
  type EpicLabels,
} from './labels.ts';
import { detectEpicPageState, isSettledState, type EpicPageState } from './pageState.ts';
import { readOrderTotal } from './order.ts';

const NOTICE_ID = 'lootclaimer-notice';
const RELOAD_MARK = 'lootclaimer-epic-reloaded';

/** A captcha counts only when it is visible and has a real size. Zero-size hCaptcha frames are always present. */
export function findVisibleCaptcha(doc: Document): boolean {
  const view = doc.defaultView;
  const candidates = doc.querySelectorAll(
    'iframe[src*="hcaptcha"], iframe[title*="captcha" i], iframe[src*="captcha"], [id*="hcaptcha"] iframe, .h-captcha iframe, textarea[name="h-captcha-response"]',
  );
  for (const el of Array.from(candidates)) {
    const rect = typeof (el as HTMLElement).getBoundingClientRect === 'function' ? (el as HTMLElement).getBoundingClientRect() : null;
    const style = view?.getComputedStyle ? view.getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) continue;
    if (rect && rect.width > 0 && rect.height > 0) return true;
  }
  return false;
}

export function showClaimNotice(doc: Document, text: string): void {
  let el = doc.getElementById(NOTICE_ID);
  if (!el) {
    el = doc.createElement('div');
    el.id = NOTICE_ID;
    el.setAttribute('role', 'status');
    el.setAttribute('style', [
      'position:fixed', 'top:12px', 'left:50%', 'transform:translateX(-50%)', 'z-index:2147483647',
      'background:#1d2026', 'color:#fff', 'padding:10px 14px', 'border-radius:8px',
      'font:13px system-ui,sans-serif', 'box-shadow:0 4px 16px rgba(0,0,0,.35)', 'max-width:90vw', 'text-align:center',
    ].join(';'));
    (doc.body ?? doc.documentElement).appendChild(el);
  }
  el.textContent = text;
}

export function removeClaimNotice(doc: Document): void {
  doc.getElementById(NOTICE_ID)?.remove();
}

function labelOf(el: Element): string {
  return normalizeLabel(el.getAttribute('aria-label') || el.textContent || '');
}

function isContinueLabel(text: string, labels: EpicLabels): boolean {
  const n = normalizeLabel(text);
  return labels.continue.some((c) => n === normalizeLabel(c));
}

/** Find a same-origin checkout document (dialog iframe) or fall back to the page itself. */
export function checkoutDocument(doc: Document): Document {
  const frames = Array.from(doc.querySelectorAll('iframe'));
  for (const frame of frames) {
    try {
      const inner = (frame as HTMLIFrameElement).contentDocument;
      if (inner && inner.body && (inner.body.textContent ?? '').trim().length > 0) return inner;
    } catch {
      // cross-origin frame: ignore
    }
  }
  return doc;
}

/** Click a checkout button. Paid labels are clicked ONLY when the total proves the order is free. */
export function clickCheckoutButton(doc: Document, labels: EpicLabels = BUILTIN_LABELS): 'clicked-free' | 'clicked-paid-with-free-total' | 'none' | 'priced' {
  const buttons = Array.from(doc.querySelectorAll('button, [role="button"], a.button'));
  const total = () => readOrderTotal(doc, labels);

  for (const btn of buttons) {
    const label = labelOf(btn);
    if (!label) continue;
    if (isContinueLabel(label, labels)) continue;
    if (isPaidOrderLabel(label, labels)) {
      const t = total();
      if (t === 'priced') return 'priced';
      if (t === 'free') {
        (btn as HTMLElement).click();
        return 'clicked-paid-with-free-total';
      }
      continue;
    }
    if (hasFreeConfirmLabel(label, labels)) {
      const t = total();
      if (t === 'priced') return 'priced';
      (btn as HTMLElement).click();
      return 'clicked-free';
    }
  }
  return 'none';
}

function hasFreeConfirmLabel(label: string, labels: EpicLabels): boolean {
  const free = labels.freeOrder.map(normalizeLabel);
  // "add to library" or the localized equivalents; never "buy now"/"in library".
  return free.some((f) => label === f || label.startsWith(`${f} `)) && !/buy|in library|purchase/.test(label);
}

function clickContinueIfShown(doc: Document, labels: EpicLabels): boolean {
  const text = normalizeLabel(doc.body?.textContent ?? '');
  const blocked =
    labels.deviceNotSupported.some((p) => text.includes(normalizeLabel(p))) ||
    text.includes('not available on this device');
  if (!blocked) return false;
  for (const btn of Array.from(doc.querySelectorAll('button, [role="button"]'))) {
    if (isContinueLabel(labelOf(btn), labels)) {
      (btn as HTMLElement).click();
      return true;
    }
  }
  return false;
}

function isPurchaseDone(doc: Document, labels: EpicLabels): boolean {
  if (doc.querySelector('[data-testid="purchase-done"], [data-testid="purchase-done-modal"]')) return true;
  const text = normalizeLabel(doc.body?.textContent ?? '');
  return labels.done.some((d) => text.includes(normalizeLabel(d)));
}

async function waitOutUserCheck(ctx: ContentCtx, doc: Document, isBlocked: () => boolean, message: string): Promise<boolean> {
  await ctx.bringToFront();
  showClaimNotice(doc, message);
  const deadline = ctx.now() + EPIC_USER_WAIT_CAP;
  while (ctx.now() < deadline) {
    if (!isBlocked()) {
      removeClaimNotice(doc);
      return true;
    }
    await ctx.sleep(1500);
  }
  return false;
}

function settleState(doc: Document, labels: EpicLabels): EpicPageState {
  return detectEpicPageState(doc, labels);
}

/**
 * Claim the free game on the current Epic product page. Never throws.
 * Safety: only a "Get" button is clicked; paid labels need an order total that reads free.
 */
export async function claimEpicPage(ctx: ContentCtx, doc: Document = document, labels: EpicLabels = BUILTIN_LABELS): Promise<ClaimOutcome> {
  const hardDeadline = ctx.now() + EPIC_TAB_HARD_CAP;
  let state = settleState(doc, labels);
  const settleBy = Math.min(hardDeadline, ctx.now() + 30_000);
  while (!isSettledState(state) && ctx.now() < settleBy) {
    await ctx.sleep(1000);
    state = settleState(doc, labels);
  }

  // Cloudflare "Just a moment": the user passes it; the page reloads and the tab is resumed.
  if (state.kind === 'securityCheck') {
    const passed = await waitOutUserCheck(ctx, doc, () => settleState(doc, labels).kind === 'securityCheck', 'LootClaimer: please wait while the security check finishes.');
    if (!passed) return { kind: 'needs-user', reason: 'security-check' };
    state = settleState(doc, labels);
  }

  if (state.kind === 'gate') {
    const passed = await waitOutUserCheck(ctx, doc, () => settleState(doc, labels).kind === 'gate', 'LootClaimer: please answer the confirmation on this page.');
    if (!passed) return { kind: 'needs-user', reason: 'gate' };
    state = settleState(doc, labels);
  }

  switch (state.kind) {
    case 'owned':
      return { kind: 'already-owned' };
    case 'signedOut':
      return { kind: 'signed-out' };
    case 'unavailable':
      return { kind: 'unavailable-region' };
    case 'priced':
      return { kind: 'priced' };
    case 'notFound':
      return { kind: 'not-found' };
    case 'pageError':
      return { kind: 'failed', note: 'Epic says the content is unavailable' };
    case 'loading':
    case 'unknown':
    case 'otherButton':
      return reloadOnceOrGiveUp(doc, state);
    case 'get':
      break;
    default:
      return { kind: 'failed', note: 'Unexpected Epic page state' };
  }

  const getButton = state.button as HTMLElement;
  getButton.click();

  // Walk the checkout: captcha, device dialog, free order confirm, done.
  let clicked = false;
  while (ctx.now() < hardDeadline) {
    await ctx.sleep(1000);

    if (findVisibleCaptcha(doc)) {
      const passed = await waitOutUserCheck(ctx, doc, () => findVisibleCaptcha(doc), 'LootClaimer: please complete the captcha to finish this claim. The tab will continue by itself.');
      if (!passed) return { kind: 'needs-user', reason: 'captcha' };
      continue;
    }

    const inner = checkoutDocument(doc);
    if (inner !== doc && findVisibleCaptcha(inner)) {
      const passed = await waitOutUserCheck(ctx, doc, () => findVisibleCaptcha(checkoutDocument(doc)), 'LootClaimer: please complete the captcha to finish this claim. The tab will continue by itself.');
      if (!passed) return { kind: 'needs-user', reason: 'captcha' };
      continue;
    }

    if (isPurchaseDone(doc, labels) || isPurchaseDone(inner, labels)) {
      removeClaimNotice(doc);
      return { kind: 'claimed' };
    }

    if (!clicked) {
      if (clickContinueIfShown(inner, labels) || clickContinueIfShown(doc, labels)) {
        await ctx.sleep(1000);
        continue;
      }
      const result = clickCheckoutButton(inner, labels);
      if (result === 'priced') return { kind: 'priced' };
      if (result === 'none' && inner !== doc) {
        const pageResult = clickCheckoutButton(doc, labels);
        if (pageResult === 'priced') return { kind: 'priced' };
        if (pageResult !== 'none') clicked = true;
      } else if (result !== 'none') {
        clicked = true;
      }
    }
  }

  if (clicked && settleState(doc, labels).kind === 'owned') return { kind: 'claimed' };
  return { kind: 'failed', note: 'Checkout did not finish in time' };
}

function reloadOnceOrGiveUp(doc: Document, state: EpicPageState): ClaimOutcome {
  // If the page shows no buy button at all, reload once per tab session, then give up.
  if (state.kind === 'unknown' || state.kind === 'loading' || state.kind === 'otherButton') {
    try {
      const storage = doc.defaultView?.sessionStorage;
      if (storage && !storage.getItem(RELOAD_MARK)) {
        storage.setItem(RELOAD_MARK, '1');
        doc.defaultView?.location.reload();
        return { kind: 'failed', note: 'reload-once' };
      }
    } catch {
      // sessionStorage can be blocked; just report.
    }
  }
  if (state.kind === 'otherButton') {
    return { kind: 'store-changed', note: `Unexpected buy button "${state.label}"` };
  }
  return { kind: 'store-changed', note: 'No buy button found on the product page' };
}
