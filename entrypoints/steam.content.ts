import { runStoreContentScript, claimFetch } from '@/core/contentBridge.ts';
import { activateSteamKey } from '@/adapters/steam/activate';
import { claimSteamPage } from '@/adapters/steam/claim.content.ts';
import { readSteamLoginState } from '@/adapters/steam/list.ts';

export default defineContentScript({
  matches: ['https://store.steampowered.com/*'],
  runAt: 'document_idle',
  main() {
    runStoreContentScript({
      platform: 'steam',
      readLoginState: () => readSteamLoginState(document),
      redeem: async (ctx,item) => item.store === 'steam' ? activateSteamKey(ctx,document,item.code) : {ok:false},
      claim: (ctx) => claimSteamPage(ctx, document, claimFetch(ctx)),
    });
  },
});
