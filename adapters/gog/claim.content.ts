import { errorMessage } from '@/core/errors.ts';
import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import { parseGiveawayClaim, parseGiveawayStatus } from './giveaway.ts';
import { codeFromRedeemUrl, isGogRedeemUrl, redeemGogCode } from './redeem.ts';

export function readGogLoginState(doc: Document): boolean | null {
  if (doc.querySelector('.menu-user__login, [data-testid="menu-user-login"]')) return false;
  if (doc.querySelector('.menu-user__avatar, .menu-user__name, [data-testid="menu-user"]')) return true;
  return null;
}

async function fetchFromPage(fetchImpl: typeof fetch, url: string): Promise<{ status: number; text: string } | null> {
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      credentials: 'include',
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

  // Redeem tab: the code arrives in the URL.
  if (isGogRedeemUrl(doc.location?.href ?? '')) {
    const code = codeFromRedeemUrl(doc.location.href);
    if (!code) return { kind: 'failed', note: 'No code in the redeem URL' };
    const result = await redeemGogCode(code, { doc, fetchImpl, sleep: ctx.sleep, now: ctx.now });
    return result.ok ? { kind: 'claimed' } : { kind: 'failed', note: result.note ?? 'Redemption failed' };
  }

  // Giveaway claim. 401/403 from a gog.com page is a definite signed-out state.
  const status = await fetchFromPage(fetchImpl, '/giveaway/status');
  if (!status) return { kind: 'failed', note: 'Could not reach GOG' };
  const parsedStatus = parseGiveawayStatus(status.status, status.text);
  if (parsedStatus === 'signed-out') return { kind: 'signed-out' };
  if (parsedStatus === 'none') return { kind: 'not-found' };
  if (parsedStatus === 'claimed') return { kind: 'already-owned' };

  const claim = await fetchFromPage(fetchImpl, '/giveaway/claim');
  if (!claim) return { kind: 'failed', note: 'Could not reach GOG' };
  try {
    const result = parseGiveawayClaim(claim.status, claim.text);
    switch (result) {
      case 'claimed':
        return { kind: 'claimed' };
      case 'already-claimed':
        return { kind: 'already-owned' };
      case 'signed-out':
        return { kind: 'signed-out' };
      default:
        return { kind: 'failed', note: `GOG claim failed (HTTP ${claim.status})` };
    }
  } catch (err) {
    return { kind: 'failed', note: errorMessage(err) };
  }
}
