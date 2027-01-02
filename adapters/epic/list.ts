import { withDiscounts } from './discounts';
import { httpGet, StoreChangedError } from '@/core/errors.ts';
import { safeHttpsImageUrl } from '@/core/storeLinks.ts';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const EPIC_API_URL =
  'https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US';
export const EPIC_STORE_BASE = 'https://store.epicgames.com/en-US';

export interface EpicSlug {
  key: string;
  url: string;
  kind: 'product' | 'bundle';
}

interface EpicMapping {
  pageSlug?: string;
  pageType?: string;
}

interface EpicPromoOffer {
  startDate?: string;
  endDate?: string;
  discountSetting?: { discountPercentage?: number };
}

interface EpicElement {
  title?: string;
  description?: string;
  productSlug?: string | null;
  urlSlug?: string | null;
  offerMappings?: EpicMapping[];
  catalogNs?: { mappings?: EpicMapping[] };
  keyImages?: Array<{ type?: string; url?: string }>;
  price?: { totalPrice?: { discountPrice?: number; originalPrice?: number } };
  promotions?: {
    promotionalOffers?: Array<{ promotionalOffers?: EpicPromoOffer[] }>;
    upcomingPromotionalOffers?: Array<{ promotionalOffers?: EpicPromoOffer[] }>;
  };
}

function cleanSlug(value: string | null | undefined): string | null {
  if (!value) return null;
  let slug = value.trim();
  if (!slug || slug === '[]' || slug === 'null' || slug === 'undefined') return null;
  // productSlug may be "slug/home"; take the first segment.
  slug = slug.split('/')[0] ?? '';
  if (!slug) return null;
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return null;
  }
  if (!slug || slug === '.' || slug === '..' || !/^[a-z0-9._-]+$/i.test(slug)) return null;
  return slug;
}

/** Resolve the store page slug: catalogNs mappings, then offerMappings, then productSlug, then urlSlug. */
export function resolveEpicSlug(element: EpicElement): EpicSlug | null {
  const candidates: Array<{ slug: string; type?: string }> = [];
  for (const m of element.catalogNs?.mappings ?? []) {
    const s = cleanSlug(m.pageSlug);
    if (s) candidates.push({ slug: s, type: m.pageType });
  }
  for (const m of element.offerMappings ?? []) {
    const s = cleanSlug(m.pageSlug);
    if (s) candidates.push({ slug: s, type: m.pageType });
  }
  const product = cleanSlug(element.productSlug);
  if (product) candidates.push({ slug: product, type: undefined });
  const urlSlug = cleanSlug(element.urlSlug);
  if (urlSlug) candidates.push({ slug: urlSlug, type: undefined });

  const first = candidates[0];
  if (!first) return null;
  const isBundle = first.type === 'bundle';
  const prefix = isBundle ? 'bundle' : 'p';
  return { key: `${prefix}/${first.slug}`, url: `${EPIC_STORE_BASE}/${prefix}/${first.slug}`, kind: isBundle ? 'bundle' : 'product' };
}

function pickImage(element: EpicElement): string | undefined {
  const images = element.keyImages ?? [];
  for (const type of ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail', 'OfferImageTall']) {
    const found = images.find((i) => i.type === type && safeHttpsImageUrl(i.url));
    const safe = safeHttpsImageUrl(found?.url);
    if (safe) return safe;
  }
  for (const i of images) {
    const safe = safeHttpsImageUrl(i.url);
    if (safe) return safe;
  }
  return undefined;
}

function pickFreeOffer(groups: Array<{ promotionalOffers?: EpicPromoOffer[] }> | undefined, now?: number): EpicPromoOffer | null {
  if (!Array.isArray(groups)) return null;
  let fallback: EpicPromoOffer | null = null;
  for (const group of groups) {
    for (const offer of group.promotionalOffers ?? []) {
      if (offer.discountSetting?.discountPercentage !== 0) continue;
      if (now != null) {
        const start = offer.startDate ? Date.parse(offer.startDate) : NaN;
        const end = offer.endDate ? Date.parse(offer.endDate) : NaN;
        const activeStart = !Number.isFinite(start) || start <= now;
        const activeEnd = !Number.isFinite(end) || end > now;
        if (activeStart && activeEnd) return offer;
        if (!fallback && Number.isFinite(end) && end > now) fallback = offer;
      } else {
        return offer;
      }
    }
  }
  return fallback;
}

/** Partition Epic promotions JSON into current and upcoming free games. Dedupes by key. */
export function parsePromotions(jsonText: string, now?: number): ListResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new StoreChangedError('Epic promotions response is not JSON');
  }
  const elements = (parsed as { data?: { Catalog?: { searchStore?: { elements?: unknown } } } })?.data?.Catalog?.searchStore?.elements;
  if (!Array.isArray(elements)) throw new StoreChangedError('Epic promotions response has no elements list');

  const current: FreeGame[] = [];
  const upcoming: FreeGame[] = [];
  const currentKeys = new Set<string>();
  const upcomingKeys = new Set<string>();

  for (const raw of elements as EpicElement[]) {
    const title = (raw.title ?? '').trim();
    const slug = resolveEpicSlug(raw);
    if (!title || !slug) continue;
    const imageUrl = pickImage(raw);
    const base: FreeGame = {
      key: slug.key,
      platform: 'epic',
      title,
      url: slug.url,
      ...(imageUrl ? { imageUrl } : {}),
      ...(raw.description ? { description: raw.description } : {}),
      kind: slug.kind === 'bundle' ? 'bundle' : 'game',
    };

    const nowOffer = pickFreeOffer(raw.promotions?.promotionalOffers, now);
    const upcomingNow = pickFreeOffer(raw.promotions?.upcomingPromotionalOffers);
    const price = raw.price?.totalPrice;
    const isCurrent = price?.discountPrice === 0 && nowOffer != null;
    if (isCurrent) {
      if (!currentKeys.has(base.key)) {
        current.push({ ...base, endDate: nowOffer.endDate ?? null, startDate: nowOffer.startDate ?? null });
        currentKeys.add(base.key);
      }
      continue;
    }
    if (upcomingNow && !currentKeys.has(base.key) && !upcomingKeys.has(base.key)) {
      upcoming.push({ ...base, endDate: upcomingNow.endDate ?? null, startDate: upcomingNow.startDate ?? null });
      upcomingKeys.add(base.key);
    }
  }

  // A key that is free right now must not also appear as upcoming.
  const dedupedUpcoming = upcoming.filter((g) => !currentKeys.has(g.key));
  return { current, upcoming: dedupedUpcoming, loginState: null };
}

export async function listEpic(ctx: AdapterCtx): Promise<ListResult> {
  const res = await httpGet(ctx.fetch, EPIC_API_URL, { headers: { Accept: 'application/json' }, credentials: 'omit' }, ctx.now);
  const text = await res.text();
  return withDiscounts(parsePromotions(text, ctx.now), ctx);
}
