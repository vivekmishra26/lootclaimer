import type { StoreAdapter } from '@/core/adapter.ts';
import { listGog, parseGogGiveaway, parseGiveawayStatus, parseGiveawayClaim } from './giveaway.ts';
import { readGogLoginState } from './claim.content.ts';

export const gogAdapter: StoreAdapter = {
  id: 'gog',
  displayName: 'GOG',
  accessGroup: 'gog',
  contentMatches: ['https://www.gog.com/*'],
  loginUrl: 'https://www.gog.com/en/',
  list: listGog,
  claimMode: 'tab',
  listFallbackUrl: 'https://www.gog.com/en/games?giveaway=true',
  loginStateFromDocument: readGogLoginState,
  parsers: {
    giveaway: (html: string) => parseGogGiveaway(html),
    status: (input: string) => {
      const [status, ...rest] = input.split('\n');
      return parseGiveawayStatus(Number(status), rest.join('\n'));
    },
    claim: (input: string) => {
      const [status, ...rest] = input.split('\n');
      return parseGiveawayClaim(Number(status), rest.join('\n'));
    },
  },
};
