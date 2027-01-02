import { actionPriceConflict, isCheckoutVisible } from './order.ts';
import {
  BUILTIN_LABELS,
  containsPhrase,
  hasLabel,
  isBuyNowLabel,
  isGetLabel,
  isLoadingLabel,
  isOwnedLabel,
  isPaidOrderLabel,
  normalizeLabel,
  type EpicLabels,
} from './labels.ts';

export type EpicPageState =
  | { kind: 'get'; button: Element }
  | { kind: 'owned' }
  | { kind: 'signedOut' }
  | { kind: 'gate'; heading: string }
  | { kind: 'unavailable' }
  | { kind: 'pageError' }
  | { kind: 'notFound' }
  | { kind: 'securityCheck' }
  | { kind: 'loading' }
  | { kind: 'priced'; label: string }
  | { kind: 'otherButton'; label: string }
  | { kind: 'unknown' };

const BUY_BUTTON_SELECTOR = 'button[class*="_sidebarBuyButton_"], [data-testid="purchase-cta-button"]';
const CONTENT_GATE_SELECTOR = 'section[data-testid="content-gate"]';
const GATE_LOADING_SELECTOR = '[data-testid="content-gate-loading"]';
const SECURITY_SELECTOR = '.cf_challenge_container, #challenge-form, #challenge-running, #cf-challenge-running';

function buttonLabel(el: Element): string {
  return (el.getAttribute('aria-label') || el.textContent || '').trim();
}

function hasConflictingOwnedLabel(el: Element, labels: EpicLabels): boolean {
  const rawText = (el.textContent ?? '').trim();
  if (!rawText) return false;
  return isBuyNowLabel(rawText, labels) || isPaidOrderLabel(rawText, labels) || actionPriceConflict(el) !== null;
}

/** true / false / null (unknown), from the store navigation bar. */
export function readEpicLoginState(doc: Document): boolean | null {
  const nav = doc.querySelector('egs-navigation, [data-testid="egs-navigation"]');
  if (nav) {
    const attr = nav.getAttribute('isloggedin') ?? nav.getAttribute('data-isloggedin') ?? nav.getAttribute('data-logged-in');
    if (attr === 'false' || attr === '0') return false;
    if (attr === 'true' || attr === '1') return true;
  }
  if (Array.from(doc.querySelectorAll('[data-testid="sign-in-button"], a[href*="/login?productName="]')).some(el => isCheckoutVisible(el))) return false;
  if (Array.from(doc.querySelectorAll('[data-testid="account-menu"], [data-testid="user-avatar"]')).some(el => isCheckoutVisible(el))) return true;
  return null;
}

export function isEpicSecurityCheck(doc: Document): boolean {
  if (/^just a moment/i.test((doc.title ?? '').trim())) return true;
  return doc.querySelector(SECURITY_SELECTOR) !== null;
}

export function isEpicSitePage(doc: Document): boolean {
  const candidates: string[] = [];
  try {
    if (doc.location?.href) candidates.push(doc.location.href);
  } catch {
    // ignore
  }
  try {
    if (doc.URL) candidates.push(doc.URL);
  } catch {
    // ignore
  }
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href');
  if (canonical) candidates.push(canonical);
  for (const url of candidates) {
    try {
      if (/(^|\/)site\//.test(new URL(url).pathname)) return true;
    } catch {
      // not a URL
    }
  }
  return false;
}

export function findGetButton(doc: Document, labels: EpicLabels = BUILTIN_LABELS): Element | null {
  for (const el of Array.from(doc.querySelectorAll(BUY_BUTTON_SELECTOR))) {
    if (isGetLabel(buttonLabel(el), labels) && isCheckoutVisible(el) &&
        !el.closest(':disabled, [aria-disabled="true"]') && !actionPriceConflict(el)) return el;
  }
  return null;
}

function readGate(gate: Element, labels: EpicLabels): EpicPageState {
  const text = normalizeLabel(gate.textContent ?? '');
  const heading = normalizeLabel(gate.querySelector('h1, h2, h3')?.textContent ?? '').slice(0, 80);
  if (containsPhrase(labels.regionGate, text)) return { kind: 'unavailable' };
  if (containsPhrase(labels.errorGate, text)) return { kind: 'pageError' };
  if (containsPhrase(labels.ageGate, text) || /18\+|dob|date of birth/.test(heading)) {
    return { kind: 'gate', heading: heading || 'age gate' };
  }
  return { kind: 'gate', heading: heading || 'content gate' };
}

/** Pure page state machine over a Document. */
export function detectEpicPageState(doc: Document, labels: EpicLabels = BUILTIN_LABELS): EpicPageState {
  if (isEpicSecurityCheck(doc)) return { kind: 'securityCheck' };
  if (isEpicSitePage(doc)) return { kind: 'notFound' };
  if (readEpicLoginState(doc) === false) return { kind: 'signedOut' };

  const gate = Array.from(doc.querySelectorAll(CONTENT_GATE_SELECTOR)).find(el => isCheckoutVisible(el));
  if (gate) return readGate(gate, labels);
  if (Array.from(doc.querySelectorAll(GATE_LOADING_SELECTOR)).some(el => isCheckoutVisible(el))) return { kind: 'loading' };

  const getButton = findGetButton(doc, labels);
  if (getButton) return { kind: 'get', button: getButton };

  const buttons = Array.from(doc.querySelectorAll(BUY_BUTTON_SELECTOR)).filter(el => isCheckoutVisible(el));
  for (const el of buttons) {
    const label = buttonLabel(el);
    if (isOwnedLabel(label, labels) && !hasConflictingOwnedLabel(el, labels)) return { kind: 'owned' };
  }
  // Only fall back to generic sidebar buttons when no primary buy button is visible.
  if (buttons.length === 0) {
    const purchaseArea = doc.querySelector('section[class*="_sidebar_"]');
    if (purchaseArea) {
      for (const el of Array.from(purchaseArea.querySelectorAll('button, [role="button"]'))) {
        if (isCheckoutVisible(el) && isOwnedLabel(buttonLabel(el), labels) && !hasConflictingOwnedLabel(el, labels)) {
          return { kind: 'owned' };
        }
      }
    }
  }

  if (buttons.length > 0) {
    const pricedBtn = buttons.find((el) => {
      const lbl = buttonLabel(el);
      const raw = (el.textContent ?? '').trim();
      return (
        isBuyNowLabel(lbl, labels) ||
        isBuyNowLabel(raw, labels) ||
        isPaidOrderLabel(raw, labels) ||
        ((isGetLabel(lbl, labels) || isGetLabel(raw, labels)) && actionPriceConflict(el) === 'priced')
      );
    });
    if (pricedBtn) return { kind: 'priced', label: buttonLabel(pricedBtn) };
    const label = buttonLabel(buttons[0]!);
    if (isLoadingLabel(label, labels)) return { kind: 'loading' };
    if (isGetLabel(label, labels) && actionPriceConflict(buttons[0]!) === 'unknown') return { kind: 'otherButton', label };
    return { kind: 'otherButton', label };
  }

  if (/page not found|404/i.test(doc.title ?? '')) return { kind: 'notFound' };
  if (Array.from(doc.querySelectorAll('[data-testid="purchase-done"], [data-testid="purchase-done-modal"]')).some(el => isCheckoutVisible(el))) {
    return { kind: 'owned' };
  }
  void hasLabel;
  return { kind: 'unknown' };
}

export function isSettledState(state: EpicPageState): boolean {
  return (
    state.kind === 'get' ||
    state.kind === 'owned' ||
    state.kind === 'signedOut' ||
    state.kind === 'unavailable' ||
    state.kind === 'pageError' ||
    state.kind === 'notFound' ||
    state.kind === 'gate' ||
    state.kind === 'securityCheck' ||
    state.kind === 'priced'
  );
}
