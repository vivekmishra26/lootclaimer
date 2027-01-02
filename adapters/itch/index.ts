import type { StoreAdapter } from '@/core/adapter.ts';
import { listItch, parseItchFree, readItchLoginState } from './list.ts';

export const itchAdapter: StoreAdapter = {
  id: 'itch',
  displayName: 'itch.io',
  accessGroup: 'itch',
  contentMatches: ['https://itch.io/*', 'https://*.itch.io/*'],
  loginUrl: 'https://itch.io/games/free',
  list: listItch,
  claimMode: 'tab',
  listFallbackUrl: 'https://itch.io/games/free',
  loginStateFromDocument: (doc) => readItchLoginState(doc),
  parsers: {
    free: (html: string) => parseItchFree(html),
  },
};
