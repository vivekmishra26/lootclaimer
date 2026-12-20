import type { StoreAdapter } from '@/core/adapter.ts';
import { listItch, parseItchFree } from './list.ts';

export const itchAdapter: StoreAdapter = {
  id: 'itch',
  displayName: 'itch.io',
  accessGroup: 'itch',
  contentMatches: ['https://itch.io/*'],
  loginUrl: 'https://itch.io/login',
  list: listItch,
  claimMode: 'tab',
  listFallbackUrl: 'https://itch.io/games/free',
  parsers: {
    free: (html: string) => parseItchFree(html),
  },
};
