import { redeemGogCode } from '@/adapters/gog/redeem';
import { runStoreContentScript, claimFetch } from '@/core/contentBridge.ts';
import { claimGogPage, readGogLoginState } from '@/adapters/gog/claim.content.ts';

export default defineContentScript({
  matches: ['https://www.gog.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'gog',
      readLoginState: () => readGogLoginState(document),
      claim: (ctx) => claimGogPage(ctx, document, claimFetch(ctx)),
      redeem: (ctx, item) => redeemGogCode(item.code, { doc: document, fetchImpl: claimFetch(ctx), sleep: ctx.sleep, now: ctx.now }),
    });
  },
});
