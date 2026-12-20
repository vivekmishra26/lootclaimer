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
    const text = (b.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (pattern.test(text)) return b as HTMLElement;
  }
  return null;
}

/** Extract ?code=... from a redeem page URL. */
export function codeFromRedeemUrl(url: string): string | null {
  try {
    const code = new URL(url).searchParams.get('code');
    return code && code.trim() ? code.trim() : null;
  } catch {
    return null;
  }
}

export function isGogRedeemUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === 'www.gog.com' && /^\/[a-z]{2}\/redeem/.test(u.pathname);
  } catch {
    return false;
  }
}

export interface RedeemResult {
  ok: boolean;
  note?: string;
}

/**
 * Redeem one code on https://www.gog.com/en/redeem?code=...
 * Fills #codeInput with a React-safe setter, clicks Continue then Redeem, and confirms
 * by .success-message or by comparing owned game ids before and after.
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
  const { doc, fetchImpl, sleep, now } = options;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const deadline = now() + timeoutMs;

  const ownedBefore = await readOwnedIds(fetchImpl);
  const input = doc.querySelector('#codeInput') as HTMLInputElement | null;
  if (!input) return { ok: false, note: 'Redeem code box not found (page changed?)' };
  setReactInputValue(doc, input, code);
  await sleep(300);

  const continueBtn = findButtonByText(doc, /^continue$/i);
  if (!continueBtn) return { ok: false, note: 'Continue button not found' };
  continueBtn.click();

  let redeemBtn: HTMLElement | null = null;
  while (now() < deadline && !redeemBtn) {
    await sleep(500);
    if (doc.querySelector('.success-message')) return { ok: true };
    redeemBtn = findButtonByText(doc, /^redeem$/i);
    if (redeemBtn && (redeemBtn as HTMLButtonElement).disabled) redeemBtn = null;
  }
  if (!redeemBtn) return { ok: false, note: 'Redeem button did not become available' };
  redeemBtn.click();

  while (now() < deadline) {
    await sleep(700);
    if (doc.querySelector('.success-message')) return { ok: true };
    const text = (doc.body?.textContent ?? '').toLowerCase();
    if (/already (been )?(used|redeemed)|invalid code|code (is )?invalid|expired/.test(text)) {
      return { ok: false, note: 'GOG rejected the code (used, invalid or expired)' };
    }
    if (ownedBefore) {
      const ownedAfter = await readOwnedIds(fetchImpl);
      if (ownedAfter && ownedAfter.size > ownedBefore.size) return { ok: true };
    }
  }
  return { ok: false, note: 'Redemption was not confirmed' };
}

async function readOwnedIds(fetchImpl: typeof fetch): Promise<Set<string> | null> {
  try {
    const res = await fetchImpl('https://www.gog.com/user/data/games', { credentials: 'include' });
    if (!res.ok) return null;
    const data = (await res.json()) as { owned?: number[]; games?: unknown[] };
    if (!Array.isArray(data?.owned)) return null;
    return new Set(data.owned.map((id) => String(id)));
  } catch {
    return null;
  }
}
