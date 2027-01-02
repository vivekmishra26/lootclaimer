import { redeemGenericCode } from '@/core/redeemGeneric';
import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimPrimePage, readPrimeLoginState } from '@/adapters/primegaming/claim.content.ts';

export default defineContentScript({
  matches: ['https://gaming.amazon.com/*', 'https://luna.amazon.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'primegaming',
      redeem: async (ctx, item) =>
        item.store === 'amazon'
          ? redeemGenericCode({ doc: document, code: item.code, now: ctx.now, sleep: ctx.sleep })
          : { ok: false },
      readLoginState: () => location.origin === 'https://luna.amazon.com' ? readPrimeLoginState(document) : null,
      claim: (ctx) => claimPrimePage(ctx),
    });
  },
});
