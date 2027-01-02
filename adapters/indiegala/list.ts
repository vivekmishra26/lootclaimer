import { parse } from 'node-html-parser';
import { safeHttpsImageUrl } from '@/core/storeLinks';
import { httpGet, StoreChangedError, StoreRefusedError } from '@/core/errors.ts';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types.ts';

export const INDIEGALA_FREEBIES_URL = 'https://freebies.indiegala.com/';
export const INDIEGALA_ORIGIN = 'https://freebies.indiegala.com';

const UUID_RE = /\/products\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i;
const SLUG_PATH_RE = /^\/([a-z0-9_-]+)\/?$/i;

/** Parse the freebies listing page. Missing layout => StoreChangedError; zero cards => no freebies. */
export function parseIndieGalaFreebies(html: string): FreeGame[] {
  const root = parse(html);
  const hasLayout = root.querySelector('.products-row, .products-col, .products-col-inner, .products-title');
  if (!hasLayout) throw new StoreChangedError('IndieGala freebies layout is missing');

  const games: FreeGame[] = [];
  const seen = new Set<string>();
  for (const card of root.querySelectorAll('.products-col-inner')) {
    const title = card.querySelector('.product-title')?.textContent.trim();
    const href = card.querySelector('a.fit-click')?.getAttribute('href');
    const img = card.querySelector('img');
    const rawImageUrl = img?.getAttribute('data-img-src') || img?.getAttribute('src') || undefined;
    if (!title || !href) continue;
    let parsed: URL;
    try {
      parsed = new URL(href, INDIEGALA_FREEBIES_URL);
    } catch {
      continue;
    }
    if (
      parsed.protocol !== 'https:' ||
      parsed.origin !== INDIEGALA_ORIGIN ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      !SLUG_PATH_RE.test(parsed.pathname)
    )
      continue;
    const slug = parsed.pathname.replace(/^\/|\/+$/g, '');
    if (!slug || seen.has(slug)) continue;
    const productId = (rawImageUrl?.match(UUID_RE) ?? [])[1] ?? (href.match(UUID_RE) ?? [])[1];
    if (!productId) continue;
    const imageUrl = safeHttpsImageUrl(rawImageUrl);
    seen.add(slug);
    games.push({
      key: slug,
      platform: 'indiegala',
      title,
      url: `${INDIEGALA_ORIGIN}/${slug}`,
      ...(imageUrl ? { imageUrl } : {}),
      extra: { slug, productId },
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
  if (
    res.headers.get('cf-mitigated') === 'challenge' ||
    /<title[^>]*>\s*(?:just a moment|performing security verification|attention required!.*cloudflare|checking your browser|verifying you are human)|id=["'](?:challenge-form|challenge-running|cf-challenge-running)["']/i.test(
      html,
    )
  ) {
    throw new StoreRefusedError('IndieGala returned a security verification challenge.');
  }
  const user = parse(html).querySelector('.header-top-user');
  const signedIn = user?.querySelector('.header-top-userlogged .header-top-userlogged-name') &&
    !user.querySelector('.header-top-notlogged');
  return { current: parseIndieGalaFreebies(html), upcoming: [], loginState: signedIn ? true : null };
}
