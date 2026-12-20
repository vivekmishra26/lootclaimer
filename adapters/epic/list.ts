import { httpGet, StoreChangedError } from '@/core/errors.ts';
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
    promotionalOffers?: Array<{ promotionalOffers?: Array<{ startDate?: string; endDate?: string; discountSetting?: { discountPercentage?: number } }> }>;
    upcomingPromotionalOffers?: Array<{ promotionalOffers?: Array<{ startDate?: string; endDate?: string; discountSetting?: { discountPercentage?: number } }> }>;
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
    // keep raw
  }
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
  const isBundle =
    first.type === 'bundle' ||
    element.catalogNs?.mappings?.[0]?.pageType === 'bundle' ||
    element.offerMappings?.[0]?.pageType === 'bundle' ||
    (typeof element.productSlug === 'string' && element.productSlug === '[]' && false);
  const prefix = isBundle ? 'bundle' : 'p';
  return { key: `${prefix}/${first.slug}`, url: `${EPIC_STORE_BASE}/${prefix}/${first.slug}`, kind: isBundle ? 'bundle' : 'product' };
}

function pickImage(element: EpicElement): string | undefined {
  const images = element.keyImages ?? [];
  for (const type of ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail', 'OfferImageTall']) {
    const found = images.find((i) => i.type === type && i.url);
    if (found?.url) return found.url;
  }
  return images.find((i) => i.url)?.url;
}

function currentOffer(element: EpicElement): { startDate?: string; endDate?: string } | null {
  const first = element.promotions?.promotionalOffers?.[0]?.promotionalOffers?.[0];
  return first ?? null;
}

function upcomingOffer(element: EpicElement): { startDate?: string; endDate?: string } | null {
  const first = element.promotions?.upcomingPromotionalOffers?.[0]?.promotionalOffers?.[0];
  return first ?? null;
}

/** Partition Epic promotions JSON into current and upcoming free games. Dedupes by title during changeover. */
export function parsePromotions(jsonText: string): ListResult {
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
  const currentTitles = new Set<string>();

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

    const nowOffer = currentOffer(raw);
    const upcomingNow = upcomingOffer(raw);
    const price = raw.price?.totalPrice;
    const isCurrent =
      price?.discountPrice === 0 &&
      (raw.promotions?.promotionalOffers?.length ?? 0) > 0 &&
      nowOffer != null;
    if (isCurrent) {
      current.push({ ...base, endDate: nowOffer?.endDate ?? null, startDate: nowOffer?.startDate ?? null });
      currentTitles.add(title.toLowerCase());
      continue;
    }
    const upcomingPct = raw.promotions?.upcomingPromotionalOffers?.[0]?.promotionalOffers?.[0]?.discountSetting?.discountPercentage;
    if (upcomingPct === 0 && upcomingNow) {
      upcoming.push({ ...base, endDate: upcomingNow.endDate ?? null, startDate: upcomingNow.startDate ?? null });
    }
  }

  // A title that is free right now must not also appear as upcoming.
  const dedupedUpcoming = upcoming.filter((g) => !currentTitles.has(g.title.toLowerCase()));
  return { current, upcoming: dedupedUpcoming, loginState: null };
}

export async function listEpic(ctx: AdapterCtx): Promise<ListResult> {
  const res = await httpGet(ctx.fetch, EPIC_API_URL, { headers: { Accept: 'application/json' }, credentials: 'omit' }, ctx.now);
  const text = await res.text();
  return parsePromotions(text);
}
