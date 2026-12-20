import { runStoreContentScript } from '@/core/contentBridge.ts';
import { epicMetadata } from '@/adapters/epic/metadata.ts';
import { claimEpicPage } from '@/adapters/epic/claim.content.ts';

export default defineContentScript({
  matches: ['https://store.epicgames.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'epic',
      readLoginState: () => epicMetadata.loginStateFromDocument?.(document) ?? null,
      claim: (ctx) => claimEpicPage(ctx),
    });
  },
});
