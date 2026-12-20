import { parse } from 'node-html-parser';
import { httpGet, StoreChangedError } from '@/core/errors.ts';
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
    if (/\bds_owned\b/.test(classes)) continue;

    const href = row.getAttribute('href');
    if (!href) continue;
    const url = stripSteamQuery(href);
    const appMatch = url.match(/\/app\/(\d+)(?:\/([^/?]+))?/);
    if (!appMatch) continue;
    const appId = row.getAttribute('data-ds-appid') ?? appMatch[1]!;
    const title = row.querySelector('.title')?.textContent.trim();
    if (!title) continue;

    // Drop rows that are not free: some rows show a free package sold under another app.
    const finalAttr = row.getAttribute('data-price-final');
    let priceFinal: number;
    if (finalAttr != null && finalAttr !== '') {
      priceFinal = Number(finalAttr);
    } else {
      const finalText = row.querySelector('.discount_final_price')?.textContent.trim() ?? '';
      if (/^(free|\$?0(?:[.,]00)?)$/i.test(finalText)) priceFinal = 0;
      else priceFinal = NaN;
    }
    if (!Number.isFinite(priceFinal) || priceFinal > 0) continue;

    const tagIds = parseTagList(row.getAttribute('data-ds-tagids'));
    const descIds = parseTagList(row.getAttribute('data-ds-descids'));
    const imageUrl = row.querySelector('.search_capsule img')?.getAttribute('src') ?? undefined;
    const discount = row.querySelector('.discount_pct')?.textContent.trim() ?? '';

    games.push({
      key: appId,
      platform: 'steam',
      title,
      url,
      ...(imageUrl ? { imageUrl } : {}),
      traits: traitsFromRow(tagIds, descIds),
      extra: { discount },
    });
  }
  return games;
}

/** Login state from a Steam page document: container missing => unknown (null). */
export function readSteamLoginState(doc: Document): boolean | null {
  const actions = doc.querySelector('#global_actions');
  if (!actions) return null;
  return actions.querySelector('#account_pulldown') !== null;
}

/** Review score 0-100 for skip rules. Returns null when unavailable. */
export async function fetchSteamReviewScore(fetchImpl: typeof fetch, appId: string): Promise<number | null> {
  try {
    const res = await fetchImpl(
      `https://store.steampowered.com/appreviews/${encodeURIComponent(appId)}?json=1&language=all&purchase_type=all&num_per_page=0`,
      { credentials: 'omit' },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { query_summary?: { review_score?: number } };
    const score = data?.query_summary?.review_score;
    return typeof score === 'number' && score >= 0 && score <= 100 ? score : null;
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

  // Fill the review score trait for the Steam review skip rule. Failures are ignored.
  if (games.length > 0) {
    const scores = await Promise.all(games.map((g) => fetchSteamReviewScore(ctx.fetch, g.key)));
    games.forEach((game, i) => {
      const score = scores[i] ?? null;
      if (score != null) {
        game.traits = { ...(game.traits ?? {}), reviewScore: score };
      }
    });
  }

  return { current: games, upcoming: [], loginState: null };
}
