import { isStoreElementVisible } from '@/core/visible';
import { steamFinalPrice } from './price';
import { StoreChangedError } from '@/core/errors.ts';

export interface SteamFreeOffer {
  subId: string;
  block: Element;
}

export type FreeLicenseResult = 'ok' | 'signed-out' | 'rejected' | 'invalid-form' | 'unconfirmed';

const STEAM_ORIGIN = 'https://store.steampowered.com';

/** Find a purchase block that is discounted -100%. Paid blocks are ignored. */
export function findFreeSteamOffer(doc: Document): SteamFreeOffer | null {
  const result = inspectSteamOffer(doc);
  return result === 'conflict' ? null : result;
}

export function inspectSteamOffer(doc: Document): SteamFreeOffer | 'conflict' | null {
  let conflict = false;
  let candidate: SteamFreeOffer | null = null;
  const blocks = Array.from(doc.querySelectorAll('div.game_area_purchase_game'));
  for (const block of blocks) {
    if (!isStoreElementVisible(block)) continue;
    const discount = block.querySelector('.discount_pct');
    // Real Steam pages place aria-hidden="true" on .discount_pct alongside .discount_aria_label.
    if (!discount || !isStoreElementVisible(discount, { allowAriaHidden: true }) || discount.textContent?.trim() !== '-100%') continue;
    const price = steamFinalPrice(block);
    if (price === 'conflict') {
      conflict = true;
      continue;
    }
    if (price !== 'zero') continue;
    const link = block.querySelector('a[href^="javascript:addToCart("]');
    const href = link?.getAttribute('href') ?? '';
    const match = href.match(/javascript:addToCart\((\d+)\)/);
    if (!match || !link || !isStoreElementVisible(link)) continue;
    const actionText = [link.textContent, block.querySelector('.game_purchase_action_bg, h1, h2')?.textContent].join(' ');
    if (/\b(?:free weekend|play for free|download demo|try for free)\b/i.test(actionText)) continue;
    if (!candidate) candidate = { subId: match[1]!, block };
  }
  return conflict ? 'conflict' : candidate;
}

/** The page says the game is already in the account's library. */
export function isSteamOwned(doc: Document): boolean {
  const ownedBanner = Array.from(doc.querySelectorAll('.game_area_already_owned, #inLibrary')).some(
    (el) => isStoreElementVisible(el) && /already in your steam library/i.test(el.textContent ?? ''),
  );
  if (ownedBanner) return true;
  if (Array.from(doc.querySelectorAll('.game_purchase_status .owned, .game_purchase_status.owned')).some((el) => isStoreElementVisible(el))) {
    return true;
  }
  return Array.from(doc.querySelectorAll('.game_purchase_status')).some(
    (el) =>
      isStoreElementVisible(el) &&
      Array.from(el.childNodes).some((node) => node.nodeType === 3 && /already in your steam library/i.test(node.textContent ?? '')),
  );
}

export function isSteamAgeCheckPage(doc: Document): boolean {
  if (Array.from(doc.querySelectorAll('#app_agegate, #age_gate, .agegate_birthday_selector')).some((el) => isStoreElementVisible(el))) {
    return true;
  }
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
  expectedAppId?: string,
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
  if (action.username || action.password || action.search || action.hash || action.origin !== STEAM_ORIGIN) return 'invalid-form';
  if (action.pathname.replace(/\/$/, '') !== '/freelicense/addfreelicense/' + subId) return 'invalid-form';

  const body = new URLSearchParams();
  for (const input of Array.from(form.querySelectorAll('input[name]'))) {
    const name = input.getAttribute('name');
    if (!name) continue;
    if (input.getAttribute('type')?.toLowerCase() !== 'hidden') continue;
    if (name === 'navdata_appid') {
      const value = input.getAttribute('value') ?? '';
      if (expectedAppId && value !== expectedAppId) return 'invalid-form';
      continue;
    }
    if (!['subid', 'sessionid'].includes(name)) continue;
    if (name === 'subid' && input.getAttribute('value') !== subId) return 'invalid-form';
    body.append(name, input.getAttribute('value') ?? '');
  }
  if (!body.get('sessionid')?.trim()) return 'invalid-form';
  if (!body.has('subid')) body.set('subid', subId);

  let res: Response;
  try {
    res = await fetchImpl(action.href, {
      method: 'POST',
      credentials: 'include',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: body.toString(),
    });
  } catch {
    // The server may already have processed this POST.
    return 'unconfirmed';
  }

  const finalUrl = res.url || '';
  if (/\/login(\/|$|\?)/.test(finalUrl) || res.status === 401) return 'signed-out';
  if (!res.ok) return res.status >= 500 || res.status === 408 ? 'unconfirmed' : 'rejected';
  try {
    const text = await res.text();
    const result = JSON.parse(text) as { success?: unknown; error?: unknown; message?: unknown; strError?: unknown };
    if (result?.success === 1 || result?.success === true) return 'ok';
    const detail = [result?.error, result?.message, result?.strError].filter((v): v is string => typeof v === 'string').join(' ');
    if (
      (result?.success === 0 || result?.success === false) &&
      /\b(?:please\s+(?:log\s*in|sign\s*in)|not\s+logged\s+in|sign\s+in\s+required|session\s+expired)\b/i.test(detail)
    ) {
      return 'signed-out';
    }
    if (result?.success === 0 || result?.success === false) return 'rejected';
    return 'unconfirmed';
  } catch {
    return 'unconfirmed';
  }
}

export function assertFreeOffer(offer: SteamFreeOffer | null): SteamFreeOffer {
  if (!offer) throw new StoreChangedError('No -100% purchase block found');
  return offer;
}
