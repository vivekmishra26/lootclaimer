import { spinWheel } from '@/adapters/indiegala/wheel';
import { sendQueueMessage } from '@/core/messaging';
import { runStoreContentScript, claimFetch } from '@/core/contentBridge.ts';
import { claimIndieGalaPage, readIndieGalaLoginState } from '@/adapters/indiegala/claim.content.ts';

export default defineContentScript({
  matches: ['https://freebies.indiegala.com/*', 'https://www.indiegala.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'indiegala',
      readLoginState: () => readIndieGalaLoginState(document),
      claim: (ctx) =>
        ctx.game?.extra?.wheel === true
          ? spinWheel(
              ctx,
              document,
              async (code) =>
                (
                  await sendQueueMessage({
                    target: 'background',
                    action: 'redeemCode',
                    data: { code, gameKey: ctx.game?.key, attempt: ctx.attempt },
                  })
                ).ok === true,
            )
          : claimIndieGalaPage(ctx, document, claimFetch(ctx)),
    });
  },
});
