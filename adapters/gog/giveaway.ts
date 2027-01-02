import { parse } from 'node-html-parser';
import { httpGet, StoreChangedError } from '@/core/errors.ts';
import { safeHttpsImageUrl } from '@/core/storeLinks';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const GOG_HOME_URL = 'https://www.gog.com/en/';
export const GOG_GIVEAWAY_PAGE = 'https://www.gog.com/en/games?giveaway=true';

interface GogProduct {
  id?: string | number;
  title?: string;
  slug?: string;
  coverHorizontal?: string;
  coverVertical?: string;
  productType?: string;
}

interface GogSectionProps {
  product?: GogProduct;
  endDate?: string;
}

/** Read the embedded store-state JSON. Throws StoreChangedError when it is missing or unreadable. */
export function readGogStoreState(html: string): Record<string, unknown> {
  const root = parse(html);
  const script = root.querySelector('script#gogcom-store-state');
  if (!script) throw new StoreChangedError('GOG store state script is missing');
  try {
    const parsed = JSON.parse(script.textContent);
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    return parsed as Record<string, unknown>;
  } catch {
    throw new StoreChangedError('GOG store state is not valid JSON');
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function toGiveawayGame(props: unknown | null, now: number): FreeGame | null {
  if (!props) throw new StoreChangedError('GOG giveaway section has no properties');
  const p = asRecord(props) as GogSectionProps | null;
  if (!p) throw new StoreChangedError('GOG giveaway properties are not an object');
  if (!p.product || typeof p.product !== 'object') throw new StoreChangedError('GOG giveaway has no product');
  const product = p.product;
  if (!product.id || !product.title || !product.slug) throw new StoreChangedError('GOG giveaway product is incomplete');
  const slug = String(product.slug);
  if (!/^[a-z0-9_-]+$/i.test(slug)) throw new StoreChangedError('GOG giveaway product slug is invalid');
  if (p.endDate) {
    const end = Date.parse(p.endDate);
    if (Number.isFinite(end) && end <= now) return null;
  }
  const image = safeHttpsImageUrl(product.coverHorizontal) ?? safeHttpsImageUrl(product.coverVertical);
  return {
    key: String(product.id),
    platform: 'gog',
    title: product.title,
    url: `https://www.gog.com/en/game/${slug}`,
    ...(image ? { imageUrl: image } : {}),
    endDate: p.endDate ?? null,
    kind: product.productType === 'game' ? 'game' : 'bundle',
    extra: { slug, productId: String(product.id) },
  };
}

/**
 * Parse the GOG homepage for the running giveaway.
 * Returns null when no giveaway section exists or the giveaway has ended.
 */
export function parseGogGiveaway(html: string, now = Date.now()): FreeGame | null {
  const state = readGogStoreState(html);

  // Shape A (live, Dec 2026): keys "sections.gog/v1/pages/.../body.sections" listing section entries,
  // and "sections.gog/v1/.../sections/<sectionId>?..." holding body.properties.
  // Individual section payloads share the page prefix but have no sections list.
  const pageEntries = Object.entries(state).filter(([key]) =>
    /^sections\.gog\/v1\/pages\/[^/?]+\/?$/.test(key.split('?')[0]!));
  if (pageEntries.length > 0) {
    for (const [pageKey, pageValue] of pageEntries) {
      const body = asRecord(asRecord(pageValue)?.body);
      if (!body) throw new StoreChangedError('GOG page state has no body');
      const rawSections = body.sections;
      const sections = Array.isArray(rawSections)
        ? rawSections
        : Array.isArray(asRecord(rawSections)?.sections)
          ? (asRecord(rawSections)!.sections as unknown[])
          : null;
      if (!sections) throw new StoreChangedError('GOG page state has no sections list');
      const giveaway = sections
        .map((s) => asRecord(s))
        .find((s) => s && (s.sectionType === 'GIVEAWAY_SECTION' || s.type === 'GIVEAWAY_SECTION'));
      if (!giveaway) continue;
      const sectionId = String(giveaway.sectionId ?? giveaway.id ?? '');
      const sectionPath = pageKey.split('?')[0]!.replace(/\/$/, '') + '/sections/' + sectionId;
      const sectionKey = sectionId && Object.keys(state).find(k => k.split('?')[0] === sectionPath);
      const sectionData = sectionKey ? asRecord(state[sectionKey]) : null;
      const props = asRecord(asRecord(sectionData?.body)?.properties) ?? asRecord(giveaway.properties);
      return toGiveawayGame(props, now);
    }
    return null;
  }

  // Shape B (documented hint): page.sections[] entries with type + properties.
  const page = asRecord(state.page);
  if (page) {
    const sections = page.sections;
    if (!Array.isArray(sections)) throw new StoreChangedError('GOG store state has no sections');
    const giveaway = sections
      .map((s) => asRecord(s))
      .find((s) => s && (s.type === 'GIVEAWAY_SECTION' || s.sectionType === 'GIVEAWAY_SECTION'));
    if (!giveaway) return null;
    return toGiveawayGame(giveaway.properties, now);
  }

  throw new StoreChangedError('GOG store state has an unknown shape');
}

export async function listGog(ctx: AdapterCtx): Promise<ListResult> {
  const res = await httpGet(ctx.fetch, GOG_HOME_URL, {
    credentials: 'include',
    headers: { 'Accept-Language': 'en-US,en;q=0.9' },
  }, ctx.now);
  const html = await res.text();
  const game = parseGogGiveaway(html, ctx.now);
  if (game) {
    game.url = GOG_HOME_URL;
    game.extra = { ...game.extra, consentRequired: true, canClaim: false };
    try {
      const response = await ctx.fetch('https://www.gog.com/giveaway/status', {
        credentials: 'include', redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' },
      });
      const status = parseGiveawayStatus(response.status, await response.text());
      if (status === 'none') return { current: [], upcoming: [], loginState: null };
      if (status === 'claimed') game.extra.owned = true;
    } catch { /* Unknown ownership leaves the offer open for manual review. */ }
  }
  return { current: game ? [game] : [], upcoming: [], loginState: null };
}

export type GogStatusResult = 'claimed' | 'available' | 'none' | 'signed-out' | 'unknown';

/** Map GET /giveaway/status. 401/403 means signed out only when called from a gog.com page. */
export function parseGiveawayStatus(status: number, bodyText: string): GogStatusResult {
  if (status === 401 || status === 403) return 'signed-out';
  if (status === 404) return 'none';
  if (status < 200 || status >= 300) return 'unknown';
  try {
    const data = JSON.parse(bodyText) as { isClaimed?: unknown };
    if (data.isClaimed === true) return 'claimed';
    if (data.isClaimed === false) return 'available';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export type GogClaimResult = 'claimed' | 'already-claimed' | 'signed-out' | 'failed';

/** Map GET /giveaway/claim. An empty object means the claim went through. */
export function parseGiveawayClaim(status: number, bodyText: string): GogClaimResult {
  if (status === 401 || status === 403) return 'signed-out';
  const text = (bodyText ?? '').trim();
  if (/already claimed/i.test(text)) return 'already-claimed';
  if (status < 200 || status >= 300) return 'failed';
  if (text === '' || text === '{}' || text === '[]') return 'claimed';
  try {
    const data = JSON.parse(text);
    if (data && typeof data === 'object' && Object.keys(data).length === 0) return 'claimed';
    if (typeof data?.message === 'string' && /already claimed/i.test(data.message)) return 'already-claimed';
  } catch {
    // plain text body
  }
  return 'failed';
}
