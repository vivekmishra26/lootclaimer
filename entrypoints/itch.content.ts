import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimItchPage } from '@/adapters/itch/claim.content.ts';

export default defineContentScript({
  matches: ['https://itch.io/*', 'https://*.itch.io/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'itch',
      claim: (ctx) => claimItchPage(ctx),
    });
  },
});
