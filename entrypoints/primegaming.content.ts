import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimPrimePage, readPrimeLoginState } from '@/adapters/primegaming/claim.content.ts';

export default defineContentScript({
  matches: ['https://gaming.amazon.com/*', 'https://luna.amazon.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'primegaming',
      readLoginState: () => readPrimeLoginState(document),
      claim: (ctx) => claimPrimePage(ctx),
    });
  },
});
