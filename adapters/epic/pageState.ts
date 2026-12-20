import {
  BUILTIN_LABELS,
  containsPhrase,
  hasLabel,
  isBuyNowLabel,
  isGetLabel,
  isLoadingLabel,
  isOwnedLabel,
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

/** true / false / null (unknown), from the store navigation bar. */
export function readEpicLoginState(doc: Document): boolean | null {
  const nav = doc.querySelector('egs-navigation, [data-testid="egs-navigation"]');
  if (nav) {
    const attr = nav.getAttribute('isloggedin') ?? nav.getAttribute('data-isloggedin') ?? nav.getAttribute('data-logged-in');
    if (attr === 'false' || attr === '0') return false;
    if (attr === 'true' || attr === '1') return true;
  }
  if (doc.querySelector('[data-testid="sign-in-button"], a[href*="/login?productName="]')) return false;
  if (doc.querySelector('[data-testid="account-menu"], [data-testid="user-avatar"]')) return true;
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
    if (isGetLabel(buttonLabel(el), labels)) return el;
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

  const gate = doc.querySelector(CONTENT_GATE_SELECTOR);
  if (gate) return readGate(gate, labels);
  if (doc.querySelector(GATE_LOADING_SELECTOR)) return { kind: 'loading' };

  const getButton = findGetButton(doc, labels);
  if (getButton) return { kind: 'get', button: getButton };

  for (const el of Array.from(doc.querySelectorAll(BUY_BUTTON_SELECTOR))) {
    const label = buttonLabel(el);
    if (isOwnedLabel(label, labels)) return { kind: 'owned' };
  }
  // Owned text can also sit outside the buy button.
  const purchaseArea = doc.querySelector('section[class*="_sidebar_"]');
  if (purchaseArea) {
    for (const el of Array.from(purchaseArea.querySelectorAll('button, [role="button"]'))) {
      if (isOwnedLabel(buttonLabel(el), labels)) return { kind: 'owned' };
    }
  }

  const buttons = Array.from(doc.querySelectorAll(BUY_BUTTON_SELECTOR));
  if (buttons.length > 0) {
    const label = buttonLabel(buttons[0]!);
    if (isLoadingLabel(label, labels)) return { kind: 'loading' };
    if (isBuyNowLabel(label, labels)) return { kind: 'priced', label };
    return { kind: 'otherButton', label };
  }

  if (/page not found|404/i.test(doc.title ?? '')) return { kind: 'notFound' };
  if (doc.querySelector('[data-testid="purchase-done"], [data-testid="purchase-done-modal"]')) return { kind: 'owned' };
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
