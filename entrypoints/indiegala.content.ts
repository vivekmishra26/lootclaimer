import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimIndieGalaPage, readIndieGalaLoginState } from '@/adapters/indiegala/claim.content.ts';

export default defineContentScript({
  matches: ['https://freebies.indiegala.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'indiegala',
      readLoginState: () => readIndieGalaLoginState(document),
      claim: (ctx) => claimIndieGalaPage(ctx),
    });
  },
});
