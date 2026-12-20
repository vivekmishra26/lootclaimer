import { parse } from 'node-html-parser';
import { httpGet, StoreChangedError } from '@/core/errors.ts';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const INDIEGALA_FREEBIES_URL = 'https://freebies.indiegala.com/';

const UUID_RE = /\/products\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i;

/** Parse the freebies listing page. Missing layout => StoreChangedError; zero cards => no freebies. */
export function parseIndieGalaFreebies(html: string): FreeGame[] {
  const root = parse(html);
  const hasLayout = root.querySelector('.products-row, .products-col, .products-col-inner, .products-title');
  if (!hasLayout) throw new StoreChangedError('IndieGala freebies layout is missing');

  const games: FreeGame[] = [];
  for (const card of root.querySelectorAll('.products-col-inner')) {
    const title = card.querySelector('.product-title')?.textContent.trim();
    const href = card.querySelector('a.fit-click')?.getAttribute('href');
    const img = card.querySelector('img');
    const imageUrl = img?.getAttribute('data-img-src') || img?.getAttribute('src') || undefined;
    if (!title || !href) continue;
    const url = href.startsWith('http') ? href : `https://freebies.indiegala.com${href.startsWith('/') ? '' : '/'}${href}`;
    const slug = url.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? '';
    const productId = (imageUrl?.match(UUID_RE) ?? [])[1] ?? (href.match(UUID_RE) ?? [])[1];
    if (!slug) continue;
    games.push({
      key: slug,
      platform: 'indiegala',
      title,
      url,
      ...(imageUrl ? { imageUrl } : {}),
      extra: { slug, ...(productId ? { productId } : {}) },
    });
  }
  return games;
}

export async function listIndieGala(ctx: AdapterCtx): Promise<ListResult> {
  const res = await httpGet(ctx.fetch, INDIEGALA_FREEBIES_URL, {
    credentials: 'include',
    headers: { 'Accept-Language': 'en-US,en;q=0.9' },
  }, ctx.now);
  const html = await res.text();
  return { current: parseIndieGalaFreebies(html), upcoming: [], loginState: null };
}
