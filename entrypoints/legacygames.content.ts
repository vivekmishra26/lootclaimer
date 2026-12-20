import { runStoreContentScript } from '@/core/contentBridge.ts';
import { redeemGenericCode } from '@/core/redeemGeneric.ts';

export default defineContentScript({
  matches: ['https://promo.legacygames.com/*', 'https://legacygames.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'primegaming',
      claim: async () => ({ kind: 'failed', note: 'Legacy Games pages only handle code redemption' }),
      redeem: async (ctx, redeem) =>
        redeemGenericCode({ doc: document, code: redeem.code, sleep: ctx.sleep, now: ctx.now }),
    });
  },
});
