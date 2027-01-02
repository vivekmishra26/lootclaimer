import { runStoreContentScript } from '@/core/contentBridge';
import { claimFab } from '@/adapters/fab/claim';
import { fabLogin } from '@/adapters/fab/session';

export default defineContentScript({
  matches: ['https://www.fab.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    runStoreContentScript({
      platform: 'fab',
      readLoginState: () => fabLogin(document),
      // License choice is personal. Never click Buy now or accept terms on the user's behalf.
      claim: ctx => claimFab(ctx,document),
    });
  },
});
