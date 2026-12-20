import { runStoreContentScript } from '@/core/contentBridge.ts';
import { claimSteamPage } from '@/adapters/steam/claim.content.ts';
import { readSteamLoginState } from '@/adapters/steam/list.ts';

export default defineContentScript({
  matches: ['https://store.steampowered.com/*'],
  runAt: 'document_idle',
  main() {
    runStoreContentScript({
      platform: 'steam',
      readLoginState: () => readSteamLoginState(document),
      claim: (ctx) => claimSteamPage(ctx),
    });
  },
});
