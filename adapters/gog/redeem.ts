import { isStoreElementVisible } from '@/core/visible';

/** Set a React-controlled input value so the page's own handlers see the change. */
export function setReactInputValue(doc: Document, input: HTMLInputElement, value: string): void {
  const view = doc.defaultView as (Window & { HTMLInputElement?: typeof HTMLInputElement; Event?: typeof Event }) | null;
  const proto = view?.HTMLInputElement?.prototype ?? Object.getPrototypeOf(input);
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) descriptor.set.call(input, value);
  else input.value = value;
  const EventCtor = view?.Event ?? Event;
  input.dispatchEvent(new EventCtor('input', { bubbles: true }));
  input.dispatchEvent(new EventCtor('change', { bubbles: true }));
}

export function findButtonByText(doc: Document, pattern: RegExp): HTMLElement | null {
  const buttons = Array.from(doc.querySelectorAll('button, [role="button"], a.button, a.btn'));
  for (const b of buttons) {
    if (!isStoreElementVisible(b) || b.closest('[aria-disabled="true"], :disabled')) continue;
    const text = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (pattern.test(text)) return b as HTMLElement;
  }
  return null;
}

export function isGogRedeemUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === 'www.gog.com' && /^\/[a-z]{2}(?:-[a-z]{2})?\/redeem(?:\/|$)/i.test(u.pathname);
  } catch {
    return false;
  }
}

export interface RedeemResult {
  ok: boolean;
  note?: string;
}

const REJECTION_PATTERN = /already (?:been )?(?:used|redeemed)|invalid code|code (?:is )?invalid|expired/i;

function visibleTexts(doc: Document, selector: string): string[] {
  return Array.from(doc.querySelectorAll(selector))
    .filter(el => isStoreElementVisible(el))
    .map(el => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Redeem one code on https://www.gog.com/en/redeem.
 * Fills #codeInput with a React-safe setter, clicks Continue then Redeem, and confirms
 * only by a newly visible .success-message. Ambiguous outcomes keep the code saved.
 */
export async function redeemGogCode(
  code: string,
  options: {
    doc: Document;
    fetchImpl: typeof fetch;
    sleep: (ms: number) => Promise<void>;
    now: () => number;
    timeoutMs?: number;
  },
): Promise<RedeemResult> {
  const { doc, sleep, now } = options;
  void options.fetchImpl;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const deadline = now() + timeoutMs;
  const startUrl = doc.URL;
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, note: 'Redemption was not confirmed' };

  const input = doc.querySelector('#codeInput') as HTMLInputElement | null;
  if (!input || !isStoreElementVisible(input) || input.disabled || input.readOnly) {
    return { ok: false, note: 'Redeem code box not found (page changed?)' };
  }
  if (input.value) return { ok: false, note: 'Redeem code box already contains text' };

  const priorSuccess = new Set(Array.from(doc.querySelectorAll('.success-message')).filter(el => isStoreElementVisible(el)));
  const priorSuccessTexts = new Set(visibleTexts(doc, '.success-message'));
  const priorAlerts = new Set(visibleTexts(doc, '[role="alert"], [role="status"], [role="dialog"], .error, .error-message, [class*="error"]'));

  const hasNewSuccess = () => {
    const els = Array.from(doc.querySelectorAll('.success-message')).filter(el => isStoreElementVisible(el));
    return els.some(el => {
      if (!priorSuccess.has(el)) return true;
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      return Boolean(text && !priorSuccessTexts.has(text));
    });
  };
  const hasNewRejection = () =>
    visibleTexts(doc, '[role="alert"], [role="status"], [role="dialog"], .error, .error-message, [class*="error"]')
      .some(text => !priorAlerts.has(text) && REJECTION_PATTERN.test(text));

  setReactInputValue(doc, input, trimmed);
  await sleep(300);
  if (doc.URL !== startUrl) return { ok: false, note: 'Redemption was not confirmed' };

  const continueBtn = findButtonByText(doc, /^continue$/i);
  if (!continueBtn) return { ok: false, note: 'Continue button not found' };
  continueBtn.click();

  let redeemBtn: HTMLElement | null = null;
  while (now() < deadline && !redeemBtn) {
    await sleep(500);
    if (doc.URL !== startUrl) return { ok: false, note: 'Redemption was not confirmed' };
    if (hasNewRejection()) return { ok: false, note: 'GOG rejected the code (used, invalid or expired)' };
    if (hasNewSuccess()) return { ok: true };
    redeemBtn = findButtonByText(doc, /^redeem$/i);
    if (redeemBtn && (redeemBtn as HTMLButtonElement).disabled) redeemBtn = null;
  }
  if (!redeemBtn) return { ok: false, note: 'Redeem button did not become available' };
  redeemBtn.click();

  while (now() < deadline) {
    await sleep(700);
    if (doc.URL !== startUrl) return { ok: false, note: 'Redemption was not confirmed' };
    if (hasNewRejection()) return { ok: false, note: 'GOG rejected the code (used, invalid or expired)' };
    if (hasNewSuccess()) return { ok: true };
  }
  return { ok: false, note: 'Redemption was not confirmed' };
}
