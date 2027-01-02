import { steamFinalPrice } from './price';
import { checkDisclosures } from './disclosures';
import { parse } from 'node-html-parser';
import { httpGet, StoreChangedError } from '@/core/errors.ts';
import { safeHttpsImageUrl } from '@/core/storeLinks.ts';
import { isStoreElementVisible } from '@/core/visible.ts';
import type { AdapterCtx, FreeGame, GameTraits, ListResult } from '@/core/types.ts';

export const STEAM_SEARCH_URL =
  'https://store.steampowered.com/search/?sort_by=Price_ASC&maxprice=free&category1=998&specials=1&ndl=1&cc=us&l=english';

/** Strip tracking query (?snr=...) from a store link. */
export function stripSteamQuery(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return url.split('?')[0] ?? url;
  }
}

export function parseTagList(value: string | undefined): number[] {
  if (!value) return [];
  try {
    const arr = JSON.parse(value);
    return Array.isArray(arr) ? arr.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

/** Steam content descriptor ids are only present for mature content. */
export function traitsFromRow(tagIds: number[], descIds: number[]): GameTraits {
  return {
    tags: tagIds.map(String),
    mature: descIds.length > 0,
  };
}

/** Parse a Steam search result page. Missing container => StoreChangedError; empty container => no results. */
export function parseSteamSearch(html: string): FreeGame[] {
  const root = parse(html);
  const container = root.querySelector('#search_result_container');
  if (!container) throw new StoreChangedError('Steam search container is missing');
  const rows = container.querySelectorAll('a.search_result_row');
  const games: FreeGame[] = [];

  for (const row of rows) {
    const classes = row.getAttribute('class') ?? '';
    const owned = /\bds_owned\b/.test(classes);

    const href = row.getAttribute('href');
    if (!href) continue;
    const url = stripSteamQuery(href);
    const appMatch = url.match(/\/app\/(\d+)(?:\/([^/?]+))?/);
    if (!appMatch || !/^https:\/\/store\.steampowered\.com\/app\/\d+(?:\/|$)/i.test(url)) continue;
    const appId = row.getAttribute('data-ds-appid') ?? appMatch[1]!;
    if (appId !== appMatch[1]) continue;
    const title = row.querySelector('.title')?.textContent.trim();
    if (!title) continue;

    if (steamFinalPrice(row) !== 'zero') continue;

    const discount = row.querySelector('.discount_pct')?.textContent.trim() ?? '';
    if (discount !== '-100%') continue;
    const priceAreaText = row.querySelector('.search_discount_and_price, .search_price_discount_combined, .discount_block')?.textContent ?? '';
    if (/\b(?:free weekend|play for free|download demo)\b/i.test(priceAreaText)) continue;

    const tagIds = parseTagList(row.getAttribute('data-ds-tagids'));
    const descIds = parseTagList(row.getAttribute('data-ds-descids'));
    const imageUrl = safeHttpsImageUrl(row.querySelector('.search_capsule img')?.getAttribute('src'));

    const tooltip = row.querySelector('.search_review_summary')?.getAttribute('data-tooltip-html') ?? '';
    const positive = tooltip.match(/\b(100|[0-9]{1,2})% of (?:the )?[\d,]+ user reviews .*?positive/i);
    games.push({
      key: appId,
      platform: 'steam',
      title,
      url,
      ...(imageUrl ? { imageUrl } : {}),
      traits: { ...traitsFromRow(tagIds, descIds), ...(positive ? {reviewScore:Number(positive[1])} : {}) },
      extra: { discount, ...(owned ? { owned: true } : {}) },
    });
  }
  return games;
}

/** Login state from a Steam page document: container missing => unknown (null). */
export function readSteamLoginState(doc: Document): boolean | null {
  const actions = doc.querySelector('#global_actions');
  if (!actions || !isStoreElementVisible(actions)) return null;
  const pulldown = actions.querySelector('#account_pulldown');
  if (pulldown && isStoreElementVisible(pulldown)) return true;
  const loginLinks = [
    ...Array.from(actions.querySelectorAll('a[href*="/login"]')),
    ...Array.from(doc.querySelectorAll('.global_action_link[href*="/login"]')),
  ];
  if (loginLinks.some((el) => isStoreElementVisible(el))) return false;
  return null;
}

/** Same check on raw HTML from the background fetch (structural, scoped to #global_actions). */
export function readSteamLoginStateHtml(html: string): boolean | null {
  const root = parse(html);
  const actions = root.querySelector('#global_actions');
  if (!actions || actions.closest('[hidden], [inert], template, dialog:not([open])')) return null;
  const pulldown = actions.querySelector('#account_pulldown');
  if (pulldown && !pulldown.closest('[hidden], [inert], template, dialog:not([open])')) return true;
  const loginLinks = [
    ...actions.querySelectorAll('a[href*="/login"]'),
    ...root.querySelectorAll('.global_action_link[href*="/login"]'),
  ];
  if (loginLinks.some((el) => !el.closest('[hidden], [inert], template, dialog:not([open])'))) return false;
  return null;
}

/** Review score 0-100 for skip rules. Returns null when unavailable. */
export async function fetchSteamReviewScore(fetchImpl: typeof fetch, appId: string): Promise<number | null> {
  try {
    const res = await fetchImpl(
      `https://store.steampowered.com/appreviews/${encodeURIComponent(appId)}?json=1&language=all&purchase_type=all&num_per_page=0`,
      { credentials: 'omit' },
    );
    if (!res.ok) return null;
    const {total_positive: positive, total_reviews: total} = (await res.json())?.query_summary ?? {};
    // Steam's review_score is an ordinal category, not the percentage of positive reviews.
    if (!Number.isSafeInteger(positive) || !Number.isSafeInteger(total) || total <= 0 || positive < 0 || positive > total) return null;
    return Math.floor(100 * positive / total);
  } catch {
    return null;
  }
}

export async function listSteam(ctx: AdapterCtx): Promise<ListResult> {
  const res = await httpGet(ctx.fetch, STEAM_SEARCH_URL, {
    credentials: 'include',
    headers: { 'Accept-Language': 'en-US,en;q=0.9' },
  }, ctx.now);
  const html = await res.text();
  const games = parseSteamSearch(html);

  if (ctx.skipSteamAI) await checkDisclosures(games,ctx.fetch);
  // Fill the review score trait for the Steam review skip rule. Failures are ignored.
  if (games.length > 0 && ctx.steamReviewThreshold != null) {
    const scores = await Promise.all(games.map((g) => g.extra?.owned || g.traits?.reviewScore != null ? null : fetchSteamReviewScore(ctx.fetch, g.key)));
    games.forEach((game, i) => {
      const score = scores[i] ?? null;
      if (score != null) {
        game.traits = { ...(game.traits ?? {}), reviewScore: score };
      }
    });
  }

  return { current: games, upcoming: [], loginState: readSteamLoginStateHtml(html) };
}
