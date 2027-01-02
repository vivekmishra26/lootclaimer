import { parse } from 'node-html-parser';
import { httpGet, StoreChangedError } from '@/core/errors';
import { safeHttpsImageUrl } from '@/core/storeLinks';
import type { AdapterCtx, FreeGame, ListResult } from '@/core/types';

import { browseUrl, type Channel } from './browse';
export { browseUrl } from './browse';

const CURRENCY_TOKEN =
  '(?:\\p{Sc}|r\\$|usd|eur|gbp|inr|aud|cad|nzd|brl|jpy|cny|krw|try|rub|pln|mxn|chf|sek|dkk|nok|hkd|sgd|zar|aed|sar|czk|huf|ron|idr|php|vnd|twd|uah|ils|ars|clp|pen|cop|myr|thb|zł|kč|rp|rm|ft|lei)';
const NON_ZERO_PRICE_SPAN = new RegExp(
  `^(?:${CURRENCY_TOKEN}\\s*[\\d.,\\s]+|[\\d.,\\s]+\\s*${CURRENCY_TOKEN})$`,
  'iu',
);

function hasNonZeroPriceSpan(labels: string[]): boolean {
  return labels.some((label) => {
    const trimmed = label.trim();
    return NON_ZERO_PRICE_SPAN.test(trimmed) && /[1-9]/.test(trimmed);
  });
}

export function parseDiscounts(html: string, channel: Channel): FreeGame[] {
  const doc = parse(html);
  // Empty results contain a "Trending" carousel, which is not a result set.
  const cards = doc.querySelectorAll('section ul > li > [data-testid="card"]');
  if (!cards.length && !doc.structuredText.includes('No results found')) {
    throw new StoreChangedError('Epic discounted games could not be read.');
  }
  const games: FreeGame[] = [];
  for (const card of cards) {
    const href = card.querySelector('a[href]')?.getAttribute('href') ?? '';
    const key = href.match(/^\/(?:en-US\/)?(p\/[a-z0-9_-]+)$/i)?.[1];
    const title = card.querySelector('[data-testid="card-title"]')?.text.trim();
    if (!key || !title || games.some((g) => g.key === key)) continue;
    const labels = card.querySelectorAll('span').map((el) => el.text.trim());
    if (!labels.includes('Base Game') || !labels.includes('-100%') || !labels.includes('Free')) continue;
    if (hasNonZeroPriceSpan(labels)) continue;
    const safeSrc = safeHttpsImageUrl(card.querySelector('img')?.getAttribute('src'));
    const epicImage = safeSrc && /^https:\/\/[^/]+\.epicgames\.com\//.test(safeSrc) ? safeSrc : undefined;
    games.push({
      key,
      title,
      platform: 'epic',
      url: 'https://store.epicgames.com/' + key,
      ...(epicImage ? { imageUrl: epicImage } : {}),
      extra: { channel, discounted: true },
    });
  }
  return games;
}

export async function withDiscounts(weekly: ListResult, ctx: AdapterCtx): Promise<ListResult> {
  const channels: Channel[] = [];
  if (ctx.extras?.epicSales) channels.push('PC');
  if (ctx.extras?.epicMobile) channels.push('Android', 'iOS');
  for (const channel of channels) {
    try {
      let offers: FreeGame[];
      try {
        const response = await httpGet(
          ctx.fetch,
          browseUrl(channel),
          { credentials: 'omit', signal: AbortSignal.timeout(12000) },
          ctx.now,
        );
        offers = parseDiscounts(await response.text(), channel);
      } catch (error) {
        const cards = await ctx.openBrowseCards?.(channel);
        if (!cards) throw error;
        offers = parseDiscounts(cards, channel);
      }
      for (const offer of offers) {
        const existing = weekly.current.find((g) => g.key === offer.key);
        if (!existing) weekly.current.push(offer);
        else if (channel !== 'PC') {
          const baseChannel = existing.extra?.channel ? String(existing.extra.channel) : ctx.extras?.epicSales ? 'PC' : '';
          const tags = new Set([...(baseChannel ? baseChannel.split(' · ') : []), channel]);
          existing.extra = { ...existing.extra, channel: [...tags].join(' · ') };
        }
        weekly.upcoming = weekly.upcoming.filter((g) => g.key !== offer.key);
      }
    } catch {
      (weekly.warnings ??= []).push(
        `Epic ${channel} discounts could not be checked. Weekly results are still available. Open the matching Epic link in Settings and scan again.`,
      );
    }
  }
  return weekly;
}
