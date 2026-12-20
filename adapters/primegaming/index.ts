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
  list: listPrime,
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
