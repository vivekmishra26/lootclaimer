import { browser } from 'wxt/browser';
import { matchesBrowseUrl } from '@/adapters/epic/browse';
import { redeemGenericCode } from '@/core/redeemGeneric';
import { runStoreContentScript } from '@/core/contentBridge.ts';
import { epicMetadata } from '@/adapters/epic/metadata.ts';
import { claimEpicPage, epicPersonalConfirmation, removeClaimNotice } from '@/adapters/epic/claim.content.ts';

export default defineContentScript({
  matches: ['https://store.epicgames.com/*'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    browser.runtime.onMessage.addListener((message, sender, respond) => {
      if (
        sender.id !== browser.runtime.id ||
        message?.target !== 'content' ||
        message.action !== 'epicBrowseCards' ||
        !['PC', 'Android', 'iOS'].includes(message.channel) ||
        !matchesBrowseUrl(location.href, message.channel)
      )
        return false;
      const cards = Array.from(document.querySelectorAll('section ul > li > [data-testid="card"]'));
      if (!cards.length) {
        respond(document.body.innerText.includes('No results found') ? 'No results found' : null);
        return false;
      }
      const rows = cards.slice(0, 40).map((card) => {
        const item = document.createElement('li');
        const copy = card.cloneNode(true) as Element;
        copy.querySelectorAll('input, form, button, script, iframe, style').forEach((el) => el.remove());
        item.append(copy);
        return item.outerHTML;
      });
      respond('<section><ul>' + rows.join('') + '</ul></section>');
      return false;
    });
    runStoreContentScript({
      platform: 'epic',
      redeem: async (ctx, item) =>
        item.store === 'epic'
          ? redeemGenericCode({ doc: document, code: item.code, now: ctx.now, sleep: ctx.sleep })
          : { ok: false },
      readLoginState: () => epicMetadata.loginStateFromDocument?.(document) ?? null,
      readPersonalConfirmation: epicPersonalConfirmation,
      clearNotice: removeClaimNotice,
      claim: (ctx) => claimEpicPage(ctx),
    });
  },
});
