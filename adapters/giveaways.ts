import type { FreeGame } from '@/core/types';

export interface OfferCard {
  title: string;
  url: string;
  label: string;
  price: string;
  end?: string;
}

const EXCLUDED_OFFER = /\b(?:trial|demo|weekend|starter|free[ -]to[ -]play|free access|subscription|dlc|contest|sweepstakes|sold[ -]out|ended|out[ -]of[ -]stock|with (?:(?:any|a|your|qualifying|every) )?purchase|when you (?:buy|purchase|spend)|spend|minimum order|bonus game|bundle|soundtrack|artbook|expansion|season pass|play for free|chance to win)\b|ubisoft\+/i;
const ZERO_PRICE = /^(?:free!?|(?:US)?[$€£₹]?\s*0(?:[.,]0{1,2})?(?:\s*(?:USD|EUR|GBP|INR|€))?)$/i;
const GIVEAWAY_LABEL = /\b(?:free[ -]to[ -]keep|keep (?:it )?forever|free (?:game |steam )?key|giveaway)\b/i;
const FULL_DISCOUNT = /(?:-\s*100\s*%|100\s*%\s*off|\bsave\s+100\s*%)/i;

/** Public store cards can advertise a promotion, never prove an entitlement. */
export function giveaways(store: 'fanatical' | 'ubisoft', cards: OfferCard[], now: number): FreeGame[] {
  const origin = store === 'fanatical' ? 'https://www.fanatical.com' : 'https://store.ubisoft.com';
  const offers = new Map<string, FreeGame>();
  const rejected = new Set<string>();
  for (const card of cards) {
    let url: URL;
    try { url = new URL(card.url, origin); } catch { continue; }
    if (url.origin !== origin || url.username || url.password) continue;
    const rawKey = (store === 'fanatical'
      ? /^\/en\/game\/([a-z0-9-]+)\/?$/i
      : /^\/[a-z]{2}(?:-[a-z]{2})?\/(?:[a-z0-9-]+\/)*([a-f0-9]{24})\.html$/i).exec(url.pathname)?.[1];
    const key = rawKey?.toLowerCase();
    const title = card.title.replace(/\s+/g, ' ').trim();
    if (!key || rejected.has(key)) continue;
    if (EXCLUDED_OFFER.test(title + ' ' + card.label)) {
      rejected.add(key);
      offers.delete(key);
      continue;
    }
    const end = card.end ? Date.parse(card.end) : NaN;
    if (card.end && (!Number.isFinite(end) || end <= now)) {
      rejected.add(key);
      offers.delete(key);
      continue;
    }
    if (!title || title.length > 180 || offers.has(key)) continue;
    const price = card.price.trim();
    const zero = ZERO_PRICE.test(price);
    const giveaway = GIVEAWAY_LABEL.test(card.label);
    const fullDiscount = FULL_DISCOUNT.test(card.label);
    if (!zero || !(giveaway || fullDiscount)) continue;
    offers.set(key, {
      platform: store, key, title, url: url.origin + url.pathname,
      ...(card.end ? { endDate: new Date(end).toISOString() } : {}),
      extra: { canClaim: false },
    });
  }
  return [...offers.values()];
}
