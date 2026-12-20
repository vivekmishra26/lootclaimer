import { StoreChangedError } from '@/core/errors.ts';

export interface SteamFreeOffer {
  subId: string;
  block: Element;
}

export type FreeLicenseResult = 'ok' | 'signed-out' | 'rejected' | 'invalid-form';

const STEAM_ORIGIN = 'https://store.steampowered.com';

/** Find a purchase block that is discounted -100%. Paid blocks are ignored. */
export function findFreeSteamOffer(doc: Document): SteamFreeOffer | null {
  const blocks = Array.from(doc.querySelectorAll('div.game_area_purchase_game'));
  for (const block of blocks) {
    const pct = block.querySelector('.discount_pct')?.textContent?.trim() ?? '';
    if (pct !== '-100%') continue;
    const link = block.querySelector('a[href^="javascript:addToCart("]');
    const href = link?.getAttribute('href') ?? '';
    const match = href.match(/javascript:addToCart\((\d+)\)/);
    if (!match) continue;
    return { subId: match[1]!, block };
  }
  return null;
}

/** The page says the game is already in the account's library. */
export function isSteamOwned(doc: Document): boolean {
  const text = (doc.body?.textContent ?? '').toLowerCase();
  if (text.includes('already in your steam library')) return true;
  if (doc.querySelector('.game_purchase_status .owned, .game_area_purchase_game .owned')) return true;
  return false;
}

export function isSteamAgeCheckPage(doc: Document): boolean {
  if (doc.querySelector('#app_agegate, #age_gate, .agegate_birthday_selector')) return true;
  return /age check|mature content/i.test(doc.title ?? '');
}

/**
 * POST the page's own free-license form. Same-origin fetch from the page context,
 * so the session cookies are attached. Rejects foreign origins and non-/freelicense/ actions.
 */
export async function addFreeLicenseInMainWorld(
  doc: Document,
  subId: string,
  fetchImpl: typeof fetch = fetch,
  baseUrl: string = STEAM_ORIGIN,
): Promise<FreeLicenseResult> {
  if (!/^\d+$/.test(subId)) return 'invalid-form';
  const form = doc.querySelector(`form[name="add_to_cart_${subId}"]`);
  if (!form) return 'invalid-form';

  let action: URL;
  try {
    action = new URL(form.getAttribute('action') || baseUrl, baseUrl);
  } catch {
    return 'invalid-form';
  }
  if (action.origin !== STEAM_ORIGIN) return 'invalid-form';
  if (!action.pathname.startsWith('/freelicense/')) return 'invalid-form';

  const body = new URLSearchParams();
  for (const input of Array.from(form.querySelectorAll('input[name]'))) {
    const name = input.getAttribute('name');
    if (!name) continue;
    if (name.toLowerCase().includes('password')) continue;
    body.append(name, input.getAttribute('value') ?? '');
  }
  if (!body.has('subid')) body.set('subid', subId);

  let res: Response;
  try {
    res = await fetchImpl(action.href, {
      method: 'POST',
      credentials: 'include',
      redirect: 'follow',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
    });
  } catch {
    return 'rejected';
  }

  const finalUrl = res.url || '';
  if (/\/login(\/|$|\?)/.test(finalUrl) || res.status === 401) return 'signed-out';
  if (!res.ok) return 'rejected';
  try {
    const text = await res.text();
    if (/"success"\s*:\s*1/.test(text) || /"success"\s*:\s*true/.test(text) || text.trim() === '') return 'ok';
    if (/login|sign in/i.test(text) && /"success"\s*:\s*(0|false)/.test(text)) return 'signed-out';
    if (/"success"\s*:\s*(0|false)/.test(text)) return 'rejected';
    return 'ok';
  } catch {
    return 'ok';
  }
}

export function assertFreeOffer(offer: SteamFreeOffer | null): SteamFreeOffer {
  if (!offer) throw new StoreChangedError('No -100% purchase block found');
  return offer;
}
