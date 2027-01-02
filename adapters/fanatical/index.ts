import { browser } from 'wxt/browser';
import { StoreTabNeededError } from '@/core/errors';
import type { StoreAdapter } from '@/core/adapter';
import { isDefaultContextTab } from '@/core/storeLinks';
import { giveaways, type OfferCard } from '../giveaways';

// Standalone for scripting.executeScript. No account data, cookies or page scripts.
export function fanaticalCards(doc: Document = document): OfferCard[] | null {
  if (doc.location.origin !== 'https://www.fanatical.com' ||
      !/^\/en(?:\/?|\/search\/?|\/game\/[a-z0-9-]+\/?)$/i.test(doc.location.pathname) ||
      doc.querySelector('#challenge-form, #challenge-running, iframe[src*="challenges.cloudflare.com"]')) return null;
  const hiddenSel = 'template,[hidden],[aria-hidden="true"],[inert],dialog:not([open]),nav,footer';
  const visible = (el: Element): boolean => {
    if (el.closest('[hidden], [inert], [aria-hidden="true"], template, dialog:not([open])')) return false;
    const win = doc.defaultView;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = win?.getComputedStyle(node);
      if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse') return false;
      if (style?.opacity !== undefined && style.opacity !== '') {
        const opacity = Number(style.opacity);
        if (Number.isFinite(opacity) && opacity <= 0.01) return false;
      }
    }
    return true;
  };
  const spacedText = (root: Element): string => {
    const parts: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType === 3) {
        const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (text) parts.push(text);
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = (node as Element).tagName.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEMPLATE') return;
      for (const child of Array.from(node.childNodes)) walk(child);
    };
    walk(root);
    return parts.join(' ');
  };
  const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/en/game/"]'))
    .filter(link => !link.closest(hiddenSel) && visible(link));
  if (!links.length || !doc.querySelector('.HitCard, .card-price, main, [role="main"]')) return null;
  const cards: OfferCard[] = [];
  for (const link of links) {
    const card = link.closest('.HitCard,article,.product-card,.giveaway-card') ?? link;
    if (!visible(card)) continue;
    if (card !== link) {
      const slugs = new Set<string>();
      for (const anchor of Array.from(card.querySelectorAll<HTMLAnchorElement>('a[href*="/en/game/"]'))) {
        if (anchor.closest(hiddenSel) || !visible(anchor)) continue;
        try {
          const parsed = new URL(anchor.href, doc.location.origin);
          const slug = /^\/en\/game\/([a-z0-9-]+)\/?$/i.exec(parsed.pathname)?.[1];
          if (parsed.origin === 'https://www.fanatical.com' && slug) slugs.add(slug.toLowerCase());
        } catch { /* ignore malformed anchor */ }
      }
      if (slugs.size > 1) continue;
    }
    const image = card.querySelector('img[alt]');
    const title = (card.querySelector('h2,h3,.product-title')?.textContent ||
      image?.getAttribute('alt')?.replace(/^Product cover for /i, '') || link.getAttribute('title') || '')
      .replace(/\s+/g, ' ').trim();
    const priceEl = card.querySelector('.card-price, [data-testid="current-price"]');
    const price = priceEl && visible(priceEl) ? (priceEl.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
    const badges = Array.from(card.querySelectorAll('.badge, [class*="badge"], [class*="discount"], .card-discount'))
      .map(el => spacedText(el)).filter(Boolean).join(' ');
    const highSignal = [
      link.getAttribute('aria-label'),
      image?.getAttribute('alt'),
      price,
      badges,
    ].map(s => (s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const label = [...highSignal, spacedText(card)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (label.length > 4000) continue;
    cards.push({ title: title.slice(0, 181), url: link.href, label, price,
      end: card.getAttribute('data-end-date') || card.querySelector('time.end-date')?.getAttribute('datetime') || undefined });
    if (cards.length >= 250) break;
  }
  return cards;
}

const isEnglishHomepage = (url?: string) => /^https:\/\/www\.fanatical\.com\/en\/?(?:[?#]|$)/i.test(url ?? '');

export const fanaticalAdapter: StoreAdapter = {
  id: 'fanatical', displayName: 'Fanatical', accessGroup: 'fanatical',
  contentMatches: ['https://www.fanatical.com/*'], loginUrl: 'https://www.fanatical.com/en/', claimMode: 'manual',
  async list(ctx) {
    if (!browser.scripting?.executeScript) {
      throw new StoreTabNeededError('Open the English Fanatical homepage, let the games load, then try again.');
    }
    const tabs = (await browser.tabs.query({ url: 'https://www.fanatical.com/en*' }))
      .filter(t => isDefaultContextTab(t) && !t.discarded && t.status === 'complete' && t.id != null)
      .sort((a, b) =>
        Number(isEnglishHomepage(b.url)) - Number(isEnglishHomepage(a.url)) ||
        Number(Boolean(b.active)) - Number(Boolean(a.active)) ||
        (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
    const cards: OfferCard[] = [];
    let loaded = false;
    for (const tab of tabs.slice(0, 5)) {
      if (tab.id == null) continue;
      try {
        const [page] = await browser.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, func: fanaticalCards });
        if (page?.frameId === 0 && Array.isArray(page.result)) {
          loaded = true;
          cards.push(...page.result);
        }
      } catch { /* A tab can navigate during the check. */ }
    }
    if (!loaded) throw new StoreTabNeededError('Open the English Fanatical homepage, let the games load, then try again.');
    return { current: giveaways('fanatical', cards, ctx.now), upcoming: [], loginState: null };
  },
  parsers: {},
};
