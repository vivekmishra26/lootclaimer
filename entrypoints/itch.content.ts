import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimItchPage } from '@/adapters/itch/claim.content.ts';
import { readItchLoginState } from '@/adapters/itch/session';

export default defineContentScript({
  matches: ['https://itch.io/*', 'https://*.itch.io/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'itch',
      readLoginState: () => (location.origin === 'https://itch.io' ? readItchLoginState(document) : null),
      claim: (ctx) => claimItchPage(ctx),
    });
  },
});
