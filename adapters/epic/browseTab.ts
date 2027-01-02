import { browser } from 'wxt/browser';
import { isDefaultContextTab } from '@/core/storeLinks';
import { matchesBrowseUrl, type Channel } from './browse';

// An already open, matching public listing can supply cards if direct listing is unavailable.
// No new tabs, account HTML, cookies, forms or checkout pages are read.
export async function openBrowseCards(channel: Channel): Promise<string | null> {
  const tabs = await browser.tabs.query({ url: 'https://store.epicgames.com/browse*' });
  for (const tab of tabs) {
    if (!isDefaultContextTab(tab) || tab.id == null || !tab.url || !matchesBrowseUrl(tab.url, channel)) continue;
    try {
      const html = await browser.tabs.sendMessage(
        tab.id,
        { target: 'content', action: 'epicBrowseCards', channel },
        { frameId: 0 },
      );
      if (typeof html === 'string' && html.length > 0 && html.length < 2_000_000) return html;
    } catch {
      /* Tabs opened before granting access may need a reload. */
    }
  }
  return null;
}
