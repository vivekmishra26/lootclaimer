import { browser } from 'wxt/browser';
import { isDefaultContextTab } from '@/core/storeLinks';
import type { FreeGame, ListResult } from '@/core/types';

// Runs in the top frame of an already-open Luna claims page. Never follow a
// link or read account details. The cards alone cannot establish eligibility.
export function visibleLunaOffers(doc: Document = document) {
  if (doc.location.origin !== 'https://luna.amazon.com' || doc.location.pathname.replace(/\/$/, '') !== '/claims/home' ||
      doc.querySelector('#challenge-form, #challenge-running, form[action*="signin"]')) return [];
  const win = doc.defaultView;
  const isVisible = (el: Element): boolean => {
    if (el.closest('[hidden],[inert],[aria-hidden="true"],template,dialog:not([open])')) return false;
    for (let node: Element | null = el; win && node; node = node.parentElement) {
      const style = win.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') return false;
    }
    return true;
  };
  const offers: Array<{title:string; key:string; url:string}> = [];
  const seen = new Set<string>();
  for (const card of doc.querySelectorAll('.item-card-details')) {
    if (!isVisible(card)) continue;
    const titleEl = card.querySelector('h3');
    const title = titleEl?.textContent?.replace(/\s+/g, ' ').trim();
    const link = card.querySelector<HTMLAnchorElement>('.item-card__claim-button a[href]');
    if (!title || title.length > 200 || !titleEl || !isVisible(titleEl) || !link || !isVisible(link) ||
        !/^(claim game|get game)$/i.test((link.textContent ?? '').replace(/\s+/g, ' ').trim())) continue;
    let url: URL;
    try { url = new URL(link.href); } catch { continue; }
    const key = /^\/claims\/[a-z0-9-]+\/dp\/(amzn1\.pg\.item\.[a-f0-9-]{36})\/?$/i.exec(url.pathname)?.[1];
    if (!key || seen.has(key) || url.origin !== doc.location.origin || url.username || url.password) continue;
    seen.add(key);
    offers.push({key,title,url:url.origin + url.pathname});
  }
  return offers;
}

export async function openLunaOffers(): Promise<ListResult | null> {
  if (!browser.scripting?.executeScript) return null;
  const tabs = (await browser.tabs.query({url:'https://luna.amazon.com/claims/home*'}).catch(() => []))
    .filter(isDefaultContextTab);
  for (const tab of tabs) {
    if (tab.id == null || tab.discarded || tab.status !== 'complete') continue;
    try {
      const [page] = await browser.scripting.executeScript({
        target:{tabId:tab.id,frameIds:[0]},func:visibleLunaOffers,
      });
      if (page?.frameId !== 0 || !page.result?.length) continue;
      const current: FreeGame[] = page.result.map(offer => ({
        ...offer,platform:'primegaming',extra:{unknownEligibility:true,canClaim:false},
      }));
      return { current, upcoming: [], loginState: null, manualOffers: true };
    } catch { /* The tab can navigate while a scan is in progress. */ }
  }
  return null;
}
