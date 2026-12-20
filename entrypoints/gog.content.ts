import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimGogPage, readGogLoginState } from '@/adapters/gog/claim.content.ts';

export default defineContentScript({
  matches: ['https://www.gog.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'gog',
      readLoginState: () => readGogLoginState(document),
      claim: (ctx) => claimGogPage(ctx),
    });
  },
});
