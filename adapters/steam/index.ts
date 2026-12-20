import type { StoreAdapter } from '@/core/adapter.ts';
import { listSteam, parseSteamSearch, readSteamLoginState } from './list.ts';

export const steamAdapter: StoreAdapter = {
  id: 'steam',
  displayName: 'Steam',
  accessGroup: null,
  contentMatches: ['https://store.steampowered.com/*'],
  loginUrl: 'https://store.steampowered.com/login/',
  list: listSteam,
  claimMode: 'tab',
  listFallbackUrl: 'https://store.steampowered.com/search/?sort_by=Price_ASC&maxprice=free&specials=1',
  loginStateFromDocument: readSteamLoginState,
  parsers: {
    search: (html: string) => parseSteamSearch(html),
    loginState: (html: string) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return readSteamLoginState(doc);
    },
  },
};
