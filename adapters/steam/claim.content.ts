import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import {
  addFreeLicenseInMainWorld,
  inspectSteamOffer,
  isSteamAgeCheckPage,
  isSteamOwned,
} from './freeLicense.ts';
import { readSteamLoginState } from './list.ts';

export async function claimSteamPage(ctx: ContentCtx, doc: Document = document, fetchImpl: typeof fetch = fetch): Promise<ClaimOutcome> {
  if (isSteamAgeCheckPage(doc)) return { kind: 'needs-user', reason: 'age-check' };

  // Wait a little for the purchase area to render, exiting early on terminal page states.
  const deadline = ctx.now() + 20_000;
  while (
    ctx.now() < deadline &&
    !doc.querySelector('div.game_area_purchase_game') &&
    !isSteamAgeCheckPage(doc) &&
    readSteamLoginState(doc) !== false &&
    !isSteamOwned(doc)
  ) {
    await ctx.sleep(1000);
  }

  if (isSteamAgeCheckPage(doc)) return { kind: 'needs-user', reason: 'age-check' };
  const login = readSteamLoginState(doc);
  if (login === false) return { kind: 'signed-out' };

  if (isSteamOwned(doc)) return { kind: 'already-owned' };
  const offer = inspectSteamOffer(doc);
  if (offer === 'conflict') return { kind: 'priced' };
  if (!offer) {
    return { kind: 'store-changed', note: 'No -100% free offer found on the page (the sale may have ended)' };
  }

  const result = await addFreeLicenseInMainWorld(doc, offer.subId, fetchImpl, undefined, ctx.game?.key);
  switch (result) {
    case 'ok':
      return { kind: 'claimed' };
    case 'signed-out':
      return { kind: 'signed-out' };
    case 'unconfirmed':
      return { kind: 'unconfirmed' };
    case 'invalid-form':
      return { kind: 'store-changed', note: 'Free-license form was missing or not on store.steampowered.com' };
    default:
      return { kind: 'failed', note: 'Steam did not accept the free license request' };
  }
}
