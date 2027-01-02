import { isStoreElementVisible } from '@/core/visible';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import { parseGiveawayStatus } from './giveaway.ts';
import { isGogRedeemUrl } from './redeem.ts';

export function readGogLoginState(doc: Document): boolean | null {
  const hasVisible = (root: ParentNode, selector: string) =>
    Array.from(root.querySelectorAll(selector)).some(el => isStoreElementVisible(el));
  const menu = doc.querySelector('nav.menu-v3');
  if (menu && isStoreElementVisible(menu)) {
    if (menu.classList.contains('menu-v3--auth-pending')) return null;
    if (menu.classList.contains('menu-v3--logged-in')) return true;
    if (hasVisible(menu, '.menu-v3__top-bar-anonymous-only')) return false;
  }
  const hasLoginControl = hasVisible(doc, '.menu-user__login, [data-testid="menu-user-login"]');
  const hasUserMenu = hasVisible(doc, '.menu-user__avatar, .menu-user__name, [data-testid="menu-user"]');
  if (hasLoginControl && !hasUserMenu) return false;
  if (hasUserMenu && !hasLoginControl) return true;
  if (hasLoginControl) return false;
  return null;
}

async function fetchFromPage(fetchImpl: typeof fetch, url: string): Promise<{ status: number; text: string } | null> {
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      credentials: 'include',
      redirect: 'error',
      cache: 'no-store',
      headers: { Accept: 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest' },
    });
    return { status: res.status, text: await res.text() };
  } catch {
    return null;
  }
}

/** Claim the GOG giveaway from the gog.com page context, so the session cookie is sent. */
export async function claimGogPage(ctx: ContentCtx, doc: Document = document, fetchImpl: typeof fetch = fetch): Promise<ClaimOutcome> {
  void ctx;
  // Redeem codes are delivered only by the assigned document handshake, never via URL query params.
  if (isGogRedeemUrl(doc.location?.href ?? '')) {
    return { kind: 'unconfirmed' };
  }

  // Giveaway claim. 401/403 from a gog.com page is a definite signed-out state.
  const status = await fetchFromPage(fetchImpl, 'https://www.gog.com/giveaway/status');
  if (!status) return { kind: 'failed', note: 'Could not reach GOG' };
  const parsedStatus = parseGiveawayStatus(status.status, status.text);
  if (parsedStatus === 'signed-out') return { kind: 'signed-out' };
  if (parsedStatus === 'none') return { kind: 'not-found' };
  if (parsedStatus === 'claimed') return { kind: 'already-owned' };

  if (parsedStatus !== 'available') return { kind: 'store-changed', note: 'GOG did not confirm giveaway availability.' };
  // The live giveaway button also opts into marketing. Even stale queued
  // offers must leave that decision to the account holder.
  return { kind: 'needs-user', reason: 'gate' };
}
