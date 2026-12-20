import { parse } from 'node-html-parser';
import { httpGet, StoreChangedError } from '@/core/errors.ts';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const ITCH_FREE_URL = 'https://itch.io/games/free';

/** Parse https://itch.io/games/free. Missing grid => StoreChangedError; empty grid => no games. */
export function parseItchFree(html: string): FreeGame[] {
  const root = parse(html);
  const grid = root.querySelector('.game_grid_widget, .game_cell');
  if (!grid) throw new StoreChangedError('itch.io game grid is missing');

  const games: FreeGame[] = [];
  for (const cell of root.querySelectorAll('.game_cell')) {
    const id = cell.getAttribute('data-game_id') ?? '';
    const titleEl = cell.querySelector('.game_title .title') ?? cell.querySelector('.title');
    const link = cell.querySelector('.game_title a') ?? cell.querySelector('a.game_link') ?? titleEl;
    const href = link?.getAttribute('href');
    const title = titleEl?.textContent.trim();
    if (!href || !title) continue;
    const img = cell.querySelector('img');
    const imageUrl = img?.getAttribute('data-lazy_src') || img?.getAttribute('src') || undefined;
    const description = cell.querySelector('.game_text')?.textContent.trim() || undefined;
    const url = href.startsWith('http') ? href : `https://itch.io${href.startsWith('/') ? '' : '/'}${href}`;
    const slug = url.replace(/^https?:\/\//, '');
    games.push({
      key: id || slug,
      platform: 'itch',
      title,
      url,
      ...(imageUrl ? { imageUrl } : {}),
      ...(description ? { description } : {}),
      extra: { slug },
    });
  }
  return games;
}

export async function listItch(ctx: AdapterCtx): Promise<ListResult> {
  const res = await httpGet(ctx.fetch, ITCH_FREE_URL, {
    headers: { 'Accept-Language': 'en-US,en;q=0.9' },
  }, ctx.now);
  const html = await res.text();
  return { current: parseItchFree(html), upcoming: [], loginState: null };
}
