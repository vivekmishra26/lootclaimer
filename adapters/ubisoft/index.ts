import { parse, type HTMLElement, type Node } from 'node-html-parser';
import { errorMessage, NetworkError, StoreChangedError, StoreRefusedError } from '@/core/errors';
import type { StoreAdapter } from '@/core/adapter';
import { giveaways } from '../giveaways';

const listing = 'https://store.ubisoft.com/us/free-games';
const ZERO_PRICE = /^(?:free!?|(?:US)?[$€£₹]?\s*0(?:[.,]0{1,2})?(?:\s*(?:USD|EUR|GBP|INR|€))?)$/i;
const HIDDEN_STYLE = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0+(?:\.0+)?\s*(?=;|$))/i;

function isHiddenTile(tile: HTMLElement): boolean {
  if (tile.closest('template,[hidden],[aria-hidden="true"],[inert],dialog:not([open])')) return true;
  for (let node: HTMLElement | null = tile; node; node = node.parentNode as HTMLElement | null) {
    if (node.nodeType !== 1) continue;
    if (node.hasAttribute?.('hidden') || node.hasAttribute?.('inert') ||
        node.getAttribute?.('aria-hidden')?.toLowerCase() === 'true' ||
        node.tagName?.toUpperCase() === 'TEMPLATE' ||
        (node.tagName?.toUpperCase() === 'DIALOG' && !node.hasAttribute?.('open'))) return true;
    const style = node.getAttribute?.('style');
    if (style && HIDDEN_STYLE.test(style)) return true;
  }
  return false;
}

function spacedText(root: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const text = node.text.replace(/\s+/g, ' ').trim();
      if (text) parts.push(text);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const tag = el.tagName?.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') return;
    for (const child of el.childNodes) walk(child);
  };
  walk(root);
  return parts.join(' ');
}

export function ubisoftOffers(html: string, now = Date.now()) {
  const doc = parse(html);
  const tiles = doc.querySelectorAll('.product-tile').filter(tile => !isHiddenTile(tile));
  const noHits = doc.querySelectorAll('.search-result-no-hits').some(el => !isHiddenTile(el));
  if (!tiles.length && !noHits) {
    throw new StoreChangedError('No Ubisoft offer grid found. Check the store for regional availability.');
  }
  return giveaways('ubisoft', tiles.map(tile => {
    const prices = tile.querySelectorAll('.price-sales').map(el => el.text.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const price = prices.find(p => !ZERO_PRICE.test(p)) ?? prices[0] ?? '';
    return {
      title: tile.querySelector('.product-name')?.text.replace(/\s+/g, ' ').trim() || tile.getAttribute('data-brand') || '',
      url: tile.querySelector('a.thumb-link')?.getAttribute('href') ?? '',
      label: spacedText(tile),
      price,
      end: tile.getAttribute('data-end-date') || tile.querySelector('time.end-date')?.getAttribute('datetime'),
    };
  }), now);
}

export const ubisoftAdapter: StoreAdapter = {
  id: 'ubisoft', displayName: 'Ubisoft Connect', accessGroup: 'ubisoft',
  contentMatches: ['https://store.ubisoft.com/*'], loginUrl: listing, claimMode: 'manual',
  async list(ctx) {
    let res: Response;
    try {
      res = await ctx.fetch(listing, { credentials: 'omit', redirect: 'manual', cache: 'no-store' });
    } catch (err) {
      throw new NetworkError(errorMessage(err));
    }
    if (res.type === 'opaqueredirect' || [301, 302, 303, 307, 308].includes(res.status)) {
      throw new StoreChangedError('Ubisoft redirected the US free-games catalog. Check regional availability on Ubisoft Connect.');
    }
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      throw new StoreRefusedError(`HTTP ${res.status} from ${new URL(listing).host}`, res.status);
    }
    if (res.status === 404 || res.status === 407 || res.status === 408 || res.status >= 500) {
      throw new NetworkError(`HTTP ${res.status} from ${new URL(listing).host}`);
    }
    if (!res.ok) {
      throw new StoreChangedError(`Unexpected HTTP ${res.status} from ${new URL(listing).host}`);
    }
    return { current: ubisoftOffers(await res.text(), ctx.now), upcoming: [], loginState: null };
  },
  parsers: { offers: ubisoftOffers },
};
