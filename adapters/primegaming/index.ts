import { StoreRefusedError, StoreTabNeededError } from '@/core/errors';
import { openLunaOffers } from './visibleOffers';
import type { StoreAdapter } from '@/core/adapter.ts';
import {
  detectExternalStore,
  extractLunaCsrf,
  listPrime,
  parseLunaResponse,
  redeemUrlFor,
} from './api.ts';
import { readPrimeLoginState } from './claim.content.ts';

export const primeGamingAdapter: StoreAdapter = {
  id: 'primegaming',
  displayName: 'Prime Gaming',
  accessGroup: 'primeGaming',
  contentMatches: ['https://gaming.amazon.com/*', 'https://luna.amazon.com/*'],
  loginUrl: 'https://luna.amazon.com/claims/home',
  async list(ctx) {
    try { return await listPrime(ctx); }
    catch (error) {
      if (error instanceof StoreRefusedError && error.status === 403 && !error.message.startsWith('Prime redirected to ')) {
        const visible = await openLunaOffers();
        if (visible) return visible;
        throw new StoreTabNeededError('Open Luna’s Claim Games page, wait for the game cards, then retry. My Collection only shows games you own.');
      }
      throw error;
    }
  },
  claimMode: 'tab',
  listFallbackUrl: 'https://luna.amazon.com/claims/home',
  loginStateFromDocument: readPrimeLoginState,
  parsers: {
    csrf: (html: string) => extractLunaCsrf(html),
    response: (json: string) => parseLunaResponse(json),
    externalStore: (url: string) => detectExternalStore(url),
    redeemUrl: (input: string) => {
      const [store, code] = input.split('\n');
      return redeemUrlFor(store as never, code ?? '');
    },
  },
};
