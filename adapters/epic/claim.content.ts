import { EPIC_TAB_HARD_CAP, EPIC_USER_WAIT_CAP } from '@/core/constants.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import {
  BUILTIN_LABELS,
  isNonClaimAction,
  isPaidOrderLabel,
  normalizeLabel,
  type EpicLabels,
} from './labels.ts';
import { detectEpicPageState, isSettledState, type EpicPageState } from './pageState.ts';
import { actionPriceConflict, hasRecurringOrDepositTerms, isCheckoutVisible, readOrderTotal, visibleElementText } from './order.ts';

// A continuation in the same tab may check for ownership but must never
// restart checkout after handing a personal certification to the user.
const personalCheckouts = new WeakMap<Document, { hadOuterReceipt: boolean; hadInnerReceipt: boolean; frame: Document }>();

const CERTIFICATION_PATTERN =
  /\b(?:you\s+certify\s+that|you\s+confirm\s+(?:that\s+)?(?:you\s+are|you\s+meet)|you\s+are\s+(?:at\s+least|over)\s+\d{1,2}\b|meet\s+the\s+age\s+requirement|of\s+legal\s+age|agree\s+to\s+(?:the\s+)?(?:terms|eula)|vous\s+certifiez\s+que|vous\s+confirmez\s+(?:avoir|être)|conditions\s+g[eé]n[eé]rales|sie\s+best[aä]tigen|sie\s+versichern|mindestens\s+\d{1,2}\s+jahre|nutzungsbedingungen|certificas\s+que|confirmas\s+que\s+(?:tienes|cumples)|mayor\s+de\s+\d{1,2}|t[eé]rminos\s+y\s+condiciones)\b/i;

function getCheckoutScope(doc: Document): { scope: Document | Element; ambiguous: boolean } {
  const visible = Array.from(doc.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"]'))
    .filter(el => isCheckoutVisible(el));
  if (visible.length === 0) return { scope: doc, ambiguous: false };
  if (visible.length === 1) return { scope: visible[0]!, ambiguous: false };
  // Nested modal wrapper (e.g. [role="dialog"] > [aria-modal="true"]): pick the innermost container.
  const innermost = visible.filter((el) => !visible.some((other) => other !== el && el.contains(other)));
  if (innermost.length === 1) return { scope: innermost[0]!, ambiguous: false };
  return { scope: doc, ambiguous: true };
}

/** Read only. Never click Get or accept an agreement on a personal checkout. */
export function epicPersonalConfirmation(doc: Document = document, labels = BUILTIN_LABELS): 'claimed' | 'already-owned' | null {
  const pending = personalCheckouts.get(doc);
  if (!pending) return null;
  const state = settleState(doc, labels);
  if (state.kind === 'owned') return 'already-owned';
  const inner = checkoutDocument(doc);
  if (inner !== doc && !requiresCertification(inner, labels)) {
    const innerAllowed = inner !== pending.frame || !pending.hadInnerReceipt;
    if (innerAllowed && isPurchaseDone(inner, labels)) return 'claimed';
  }
  if (!pending.hadOuterReceipt && !requiresCertification(doc, labels) &&
      (inner === doc || !requiresCertification(inner, labels)) && isPurchaseDone(doc, labels)) {
    return 'claimed';
  }
  return null;
}

function isCheckoutConfirmCandidate(btn: Element, labels: EpicLabels): boolean {
  if (btn.matches('button[class*="_sidebarBuyButton_"], [data-testid="purchase-cta-button"]')) return false;
  const label = labelOf(btn);
  if (!label || isContinueLabel(label, labels)) return false;
  if (!isCheckoutVisible(btn) || btn.closest(':disabled, [aria-disabled="true"]')) return false;
  return isPaidOrderLabel(label, labels) || hasFreeConfirmLabel(label, labels);
}

function requiresCertification(doc: Document, labels: EpicLabels = BUILTIN_LABELS): boolean {
  const { scope } = getCheckoutScope(doc);
  const root = 'body' in scope ? scope.body : scope;
  if (!root) return false;
  const text = normalizeLabel(visibleElementText(root));
  if (!CERTIFICATION_PATTERN.test(text)) return false;
  return Array.from(scope.querySelectorAll('button,[role="button"],a.button')).some((el) =>
    isCheckoutConfirmCandidate(el, labels),
  );
}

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
      if (inner?.body && isCheckoutVisible(frame) &&
          (inner.querySelector('button, [role="button"], a.button, [data-testid="purchase-done"], [data-testid="purchase-done-modal"]') ||
           /checkout|purchase/i.test([frame.title, frame.name, frame.src].join(' ')))) return inner;
    } catch {
      // cross-origin frame: ignore
    }
  }
  return doc;
}

/** Click a checkout button. Paid labels are clicked ONLY when the total proves the order is free. */
export function clickCheckoutButton(doc: Document, labels: EpicLabels = BUILTIN_LABELS): 'clicked-free' | 'clicked-paid-with-free-total' | 'none' | 'priced' {
  const { scope: checkout, ambiguous } = getCheckoutScope(doc);
  if (ambiguous) return 'none';
  if (hasRecurringOrDepositTerms(checkout)) return 'priced';
  const buttons = checkout.querySelectorAll('button, [role="button"], a.button');
  for (const btn of buttons) {
    if (btn.matches('button[class*="_sidebarBuyButton_"], [data-testid="purchase-cta-button"]')) continue;
    const label = labelOf(btn);
    if (!label || isContinueLabel(label, labels)) continue;
    const paid = isPaidOrderLabel(label, labels);
    if (!paid && !hasFreeConfirmLabel(label, labels)) continue;
    if (!isCheckoutVisible(btn) || btn.closest(':disabled, [aria-disabled="true"]')) continue;
    const rawText = normalizeLabel(btn.textContent ?? '');
    if (/\b(?:subscribe|subscription|trial|membership)\b/i.test(rawText) || (!paid && /\b(?:buy|purchase)\b/i.test(rawText))) {
      return 'priced';
    }
    // A stale summary cannot override a price on the action itself.
    const conflict = actionPriceConflict(btn);
    if (conflict) return conflict === 'priced' ? 'priced' : 'none';
    const total = readOrderTotal(checkout, labels);
    if (total === 'priced') return 'priced';
    if (total !== 'free') return 'none';
    (btn as HTMLElement).click();
    return paid ? 'clicked-paid-with-free-total' : 'clicked-free';
  }
  return 'none';
}

function hasFreeConfirmLabel(label: string, labels: EpicLabels): boolean {
  if (isNonClaimAction(label)) return false;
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
    if (isContinueLabel(labelOf(btn), labels) && isCheckoutVisible(btn) && !actionPriceConflict(btn)) {
      (btn as HTMLElement).click();
      return true;
    }
  }
  return false;
}

function isPurchaseDone(doc: Document, labels: EpicLabels): boolean {
  const receipts = doc.querySelectorAll('[data-testid="purchase-done"], [data-testid="purchase-done-modal"]');
  if (Array.from(receipts).some(el => isCheckoutVisible(el))) return true;
  // Product descriptions, hidden templates and translations in scripts are not receipts.
  for (const el of doc.querySelectorAll('h1, h2, h3, [role="status"], [role="dialog"] p, [role="alert"]')) {
    const text = normalizeLabel(el.textContent ?? '').replace(/[.!。！]+$/, '');
    if (labels.done.some(d => text === normalizeLabel(d)) && isCheckoutVisible(el)) return true;
  }
  return false;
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
  if (personalCheckouts.has(doc)) {
    const confirmed = epicPersonalConfirmation(doc, labels);
    if (confirmed) {
      removeClaimNotice(doc);
      return { kind: confirmed };
    }
    return { kind: 'needs-user', reason: 'age-check' };
  }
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
      return reloadOnceOrGiveUp(doc,state);
    case 'loading':
    case 'unknown':
    case 'otherButton':
      return reloadOnceOrGiveUp(doc, state);
    case 'get':
      break;
    default:
      return { kind: 'failed', note: 'Unexpected Epic page state' };
  }

  // Pre-existing receipt text cannot confirm the new attempt.
  const hadReceipt = isPurchaseDone(doc, labels);
  // Firefox can defer loading Epic checkout indefinitely in a hidden tab.
  // Re-check the product after activation before touching its Get control.
  if (doc.hidden) {
    await ctx.bringToFront();
    for (let i = 0; i < 20 && doc.hidden; i++) await ctx.sleep(250);
    if (doc.hidden) return { kind: 'needs-user', reason: 'gate' };
    state = settleState(doc, labels);
    if (state.kind === 'owned') return { kind: 'already-owned' };
    if (state.kind !== 'get') return { kind: 'needs-user', reason: 'gate' };
  }
  const getButton = state.button as HTMLElement;
  getButton.click();

  // Walk the checkout: captcha, device dialog, free order confirm, done.
  let clicked = false;
  let checkoutDeadline = ctx.now() + 120_000;
  while (ctx.now() < Math.min(hardDeadline, checkoutDeadline)) {
    await ctx.sleep(1000);

    if (findVisibleCaptcha(doc)) {
      const passed = await waitOutUserCheck(ctx, doc, () => findVisibleCaptcha(doc), 'LootClaimer: please complete the captcha to finish this claim. The tab will continue by itself.');
      if (!passed) return clicked ? { kind: 'unconfirmed' } : { kind: 'needs-user', reason: 'captcha' };
      checkoutDeadline = ctx.now() + 120_000;
      continue;
    }

    const inner = checkoutDocument(doc);
    if (inner !== doc && findVisibleCaptcha(inner)) {
      const passed = await waitOutUserCheck(ctx, doc, () => findVisibleCaptcha(checkoutDocument(doc)), 'LootClaimer: please complete the captcha to finish this claim. The tab will continue by itself.');
      if (!passed) return clicked ? { kind: 'unconfirmed' } : { kind: 'needs-user', reason: 'captcha' };
      checkoutDeadline = ctx.now() + 120_000;
      continue;
    }

    if (settleState(doc, labels).kind === 'owned') {
      removeClaimNotice(doc);
      return { kind: clicked ? 'claimed' : 'already-owned' };
    }
    if (clicked && ((!hadReceipt && isPurchaseDone(doc, labels)) || (inner !== doc && isPurchaseDone(inner, labels)))) {
      removeClaimNotice(doc);
      return { kind: 'claimed' };
    }

    if (!clicked) {
      if (requiresCertification(inner, labels)) {
        personalCheckouts.set(doc, {
          hadOuterReceipt: hadReceipt,
          hadInnerReceipt: inner !== doc && isPurchaseDone(inner, labels),
          frame: inner,
        });
        showClaimNotice(doc, 'Epic needs your confirmation. Select Add to library only if the total is zero, you meet the age requirement and agree to the terms. LootClaimer will check for confirmation automatically.');
        return { kind: 'needs-user', reason: 'age-check' };
      }
      if (clickContinueIfShown(inner, labels) || clickContinueIfShown(doc, labels)) {
        await ctx.sleep(1000);
        continue;
      }
      const result = clickCheckoutButton(inner, labels);
      if (result === 'priced') return { kind: 'priced' };
      if (result !== 'none') {
        clicked = true;
        checkoutDeadline = ctx.now() + 120_000;
      }
    }
  }

  if (clicked && settleState(doc, labels).kind === 'owned') return { kind: 'claimed' };
  return clicked ? { kind: 'unconfirmed' } : { kind: 'failed', note: 'Checkout did not finish in time' };
}

function reloadOnceOrGiveUp(doc: Document, state: EpicPageState): ClaimOutcome {
  // If the page shows no buy button at all, reload once per tab session, then give up.
  if (state.kind === 'pageError' || state.kind === 'unknown' || state.kind === 'loading' || state.kind === 'otherButton') {
    try {
      const storage = doc.defaultView?.sessionStorage;
      if (storage && !storage.getItem(RELOAD_MARK)) {
        storage.setItem(RELOAD_MARK, '1');
        // The bridge reloads only after the queue persists its permission to reassign.
        return { kind: 'failed', note: 'reload-once' };
      }
    } catch {
      // sessionStorage can be blocked; just report.
    }
  }
  if (state.kind === 'pageError') return {kind:'failed',note:'Epic content unavailable after retry'};
  if (state.kind === 'otherButton') {
    return { kind: 'store-changed', note: `Unexpected buy button "${state.label}"` };
  }
  return { kind: 'store-changed', note: 'No buy button found on the product page' };
}
