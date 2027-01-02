import { runStoreContentScript } from '@/core/contentBridge.ts';
import { redeemGenericCode } from '@/core/redeemGeneric.ts';

export default defineContentScript({
  matches: ['https://account.microsoft.com/*', 'https://www.microsoft.com/*'],
  runAt: 'document_idle',
  allFrames: false,
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'primegaming',
      claim: async () => ({ kind: 'failed', note: 'Microsoft pages only handle code redemption' }),
      redeem: async (ctx, redeem) =>
        redeemGenericCode({ doc: document, code: redeem.code, sleep: ctx.sleep, now: ctx.now }),
    });
  },
});
