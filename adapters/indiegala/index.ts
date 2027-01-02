import type { StoreAdapter } from '@/core/adapter.ts';
import { listIndieGala, parseIndieGalaFreebies } from './list.ts';
import { mapAddToLibrary, readIndieGalaLoginState } from './claim.content.ts';

export const indieGalaAdapter: StoreAdapter = {
  id: 'indiegala',
  displayName: 'IndieGala',
  accessGroup: 'indieGala',
  contentMatches: ['https://freebies.indiegala.com/*', 'https://www.indiegala.com/*'],
  loginUrl: 'https://www.indiegala.com/',
  list: listIndieGala,
  claimMode: 'tab',
  listFallbackUrl: 'https://freebies.indiegala.com/',
  loginStateFromDocument: (doc) => readIndieGalaLoginState(doc),
  extraFlags: [{ path: 'indiegalaWheel', label: 'Spin the daily wheel' }],
  parsers: {
    freebies: (html: string) => parseIndieGalaFreebies(html),
    claimResponse: (input: string) => {
      const [status, ...rest] = input.split('\n');
      return mapAddToLibrary(Number(status), rest.join('\n'));
    },
  },
};
