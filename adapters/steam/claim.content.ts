import type { ClaimOutcome, ContentCtx } from '@/core/types.ts';
import {
  addFreeLicenseInMainWorld,
  findFreeSteamOffer,
  isSteamAgeCheckPage,
  isSteamOwned,
} from './freeLicense.ts';
import { readSteamLoginState } from './list.ts';

const AGE_MARK = 'lootclaimer-steam-age-answered';

/** Answer Steam's age gate once, then let the page reload. */
export function answerSteamAgeGate(doc: Document): 'answered' | 'already-answered' | 'cannot-answer' {
  let storage: Storage | undefined;
  try {
    storage = doc.defaultView?.sessionStorage;
  } catch {
    storage = undefined;
  }
  if (storage?.getItem(AGE_MARK)) return 'already-answered';

  const day = doc.querySelector('#ageDay') as HTMLSelectElement | null;
  const month = doc.querySelector('#ageMonth') as HTMLSelectElement | null;
  const year = doc.querySelector('#ageYear') as HTMLSelectElement | null;
  const button = doc.querySelector('#view_product_page_btn') as HTMLElement | null;
  if (!day || !month || !year || !button) return 'cannot-answer';

  try {
    storage?.setItem(AGE_MARK, '1');
  } catch {
    // ignore
  }
  day.value = '15';
  month.value = '1';
  year.value = '1990';
  day.dispatchEvent(new Event('change', { bubbles: true }));
  month.dispatchEvent(new Event('change', { bubbles: true }));
  year.dispatchEvent(new Event('change', { bubbles: true }));
  button.click();
  return 'answered';
}

export async function claimSteamPage(ctx: ContentCtx, doc: Document = document, fetchImpl: typeof fetch = fetch): Promise<ClaimOutcome> {
  if (isSteamAgeCheckPage(doc)) {
    const result = answerSteamAgeGate(doc);
    if (result === 'answered') return { kind: 'failed', note: 'reload-once' };
    if (result === 'already-answered') return { kind: 'store-changed', note: 'Age check still shown after answering it' };
    return { kind: 'failed', note: 'Age check could not be answered' };
  }

  // Wait a little for the purchase area to render.
  const deadline = ctx.now() + 20_000;
  while (ctx.now() < deadline && !doc.querySelector('div.game_area_purchase_game')) {
    await ctx.sleep(1000);
  }

  const login = readSteamLoginState(doc);
  if (login === false) return { kind: 'signed-out' };

  const offer = findFreeSteamOffer(doc);
  if (!offer) {
    if (isSteamOwned(doc)) return { kind: 'already-owned' };
    return { kind: 'store-changed', note: 'No -100% free offer found on the page (the sale may have ended)' };
  }

  const result = await addFreeLicenseInMainWorld(doc, offer.subId, fetchImpl);
  switch (result) {
    case 'ok':
      return { kind: 'claimed' };
    case 'signed-out':
      return { kind: 'signed-out' };
    case 'invalid-form':
      return { kind: 'store-changed', note: 'Free-license form was missing or not on store.steampowered.com' };
    default:
      return { kind: 'failed', note: 'Steam did not accept the free license request' };
  }
}
