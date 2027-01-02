import { browser } from 'wxt/browser';
import { isDefaultContextTab, safeHttpsImageUrl } from '@/core/storeLinks';
import { fabLogin } from './session';
export { fabLogin };
import { parse } from 'node-html-parser';
import type { StoreAdapter } from '@/core/adapter';
import { httpGet, StoreChangedError } from '@/core/errors';
import type { FreeGame, ListResult } from '@/core/types';

const listing = 'https://www.fab.com/limited-time-free';
const dataSelector = 'script#js-json-data-prefetched-data[type="application/json"]';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
interface Tier {
  price: number;
  discountedPrice: number;
  effectiveDiscountPercentage: number;
  discountStartDate: string;
  discountEndDate: string;
}
interface Asset {
  uid: string;
  title: string;
  isMature?: boolean;
  licenses: { priceTier: Tier }[];
  thumbnails?: { images?: { width: number; url: string }[] }[];
}
export function parseFab(html: string, now = Date.now()): ListResult {
  const root = parse(html);
  let blade;
  try {
    blade = JSON.parse(root.querySelector(dataSelector)?.rawText ?? '')['/i/blades/free_content_blade'];
  } catch {
    throw new StoreChangedError('Fab did not return its free asset listing.');
  }
  if (blade?.isLimitedFreeContent !== true || !Array.isArray(blade.tiles)) {
    throw new StoreChangedError('Fab limited-time offers could not be verified.');
  }
  const links = new Set(root.querySelectorAll('a[href]').map((a) => a.getAttribute('href')));
  const current: FreeGame[] = [];
  for (const tile of blade.tiles) {
    const asset: Asset = tile?.listing;
    if (!asset || !uuid.test(asset.uid) || typeof asset.title !== 'string' || !asset.title.trim()) continue;
    const path = '/listings/' + asset.uid;
    if (!links.has(path) || current.some((g) => g.key === asset.uid)) continue;
    if (!Array.isArray(asset.licenses) || !asset.licenses.length) continue;
    const tiers = asset.licenses.map((license) => license?.priceTier);
    if (
      !tiers.every(
        (t) =>
          t &&
          Number.isFinite(t.price) &&
          t.price > 0 &&
          t.discountedPrice === 0 &&
          t.effectiveDiscountPercentage === 100 &&
          Date.parse(t.discountStartDate) <= now &&
          now < Date.parse(t.discountEndDate),
      )
    )
      continue;
    const imageUrl = safeHttpsImageUrl(
      asset.thumbnails?.[0]?.images?.find(
        (i) => i.width >= 256 && /^https:\/\/media\.fab\.com\//.test(i.url),
      )?.url,
    );
    current.push({
      platform: 'fab',
      key: asset.uid,
      title: asset.title.trim(),
      url: 'https://www.fab.com' + path,
      imageUrl,
      endDate: new Date(Math.min(...tiers.map((t) => Date.parse(t.discountEndDate)))).toISOString(),
      traits: { mature: asset.isMature === true },
      extra: { fabVerified: true },
    });
  }
  if (blade.tiles.length && !current.length)
    throw new StoreChangedError('No active Fab licenses could be verified as free.');
  return { current, upcoming: [], loginState: null };
}

// An open listing can settle an earlier uncertain result without another acquisition.
function sameFabListing(tabUrl: string | undefined, gameUrl: string): boolean {
  if (!tabUrl) return false;
  try {
    const tab = new URL(tabUrl);
    const game = new URL(gameUrl);
    return (
      tab.protocol === 'https:' &&
      tab.origin === 'https://www.fab.com' &&
      game.origin === 'https://www.fab.com' &&
      tab.pathname.replace(/\/+$/, '') === game.pathname.replace(/\/+$/, '')
    );
  } catch {
    return false;
  }
}

/** Self-contained top-frame probe requiring both confirmed Fab sign-in and purchase-panel ownership. */
function fabOwnedWhenSignedIn(key: string): boolean {
  if (
    !key ||
    location.origin !== 'https://www.fab.com' ||
    location.pathname.replace(/\/+$/, '') !== '/listings/' + key ||
    /^(just a moment|performing security verification|attention required!.*cloudflare|verifying you are human|checking your browser)/i.test(
      document.title.trim(),
    ) ||
    document.querySelector(
      '#challenge-form, #challenge-running, #cf-challenge-running, .cf_challenge_container, #challenge-stage',
    )
  )
    return false;
  const isVisible = (el: Element): boolean => {
    if (el.closest('[hidden], [aria-hidden="true"], [inert], template, dialog:not([open])')) return false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.visibility === 'collapse' ||
        style.opacity === '0'
      )
        return false;
    }
    return true;
  };
  let signedIn: boolean | null = null;
  if (
    Array.from(
      document.querySelectorAll(
        'nav button.fabkit-Avatar--interactive[aria-label="Sign in" i], nav [data-testid="sign-in-button"]',
      ),
    ).some(isVisible)
  ) {
    signedIn = false;
  } else if (
    Array.from(
      document.querySelectorAll(
        'nav a[href*="/logout"], nav form[action*="/logout"], nav [data-testid="account-menu"], nav button.fabkit-Avatar--interactive[aria-haspopup="menu"]:not([aria-label="Sign in" i]), nav button.fabkit-Avatar--interactive img, nav button.fabkit-Avatar--interactive [class*="Avatar-initials"]',
      ),
    ).some(isVisible)
  ) {
    signedIn = true;
  } else {
    try {
      const data = JSON.parse(document.getElementById('js-json-data-prefetched-data')?.textContent || '{}');
      for (const entry of [data['/i/users/me'], data.initialState?.api?.['/i/users/me']]) {
        const user = entry?.result ?? entry;
        if (typeof user?.isAnonymous === 'boolean') {
          signedIn = !user.isAnonymous;
          break;
        }
        if (
          typeof user?.uid === 'string' &&
          !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(user.uid) &&
          user.uid &&
          (user.username || user.displayName)
        ) {
          signedIn = true;
          break;
        }
      }
    } catch {
      signedIn = null;
    }
  }
  if (signedIn !== true) return false;
  const panel =
    document.querySelector('main [data-testid="listing-purchase"]') ?? document.querySelector('main aside');
  if (!panel) return false;
  return Array.from(panel.querySelectorAll('button,a,[role=status]')).some((el) => {
    const text = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (!/^(in (my )?library|view in (my )?library|already owned)$/i.test(text) || !isVisible(el)) return false;
    if (el.tagName === 'A') {
      const href = el.getAttribute('href');
      if (href && href !== '#') {
        try {
          const url = new URL(href, location.href);
          if (url.protocol !== 'https:' || url.origin !== 'https://www.fab.com') return false;
          const listingMatch = url.pathname.match(/^\/listings\/([^/]+)/i);
          if (listingMatch && listingMatch[1]!.toLowerCase() !== key.toLowerCase()) return false;
        } catch {
          return false;
        }
      }
    }
    return true;
  });
}

export async function syncFabOwnership(list: ListResult): Promise<ListResult> {
  if (!list.current.length || !browser.scripting?.executeScript) return list;
  const tabs = (await browser.tabs.query({ url: 'https://www.fab.com/listings/*' }).catch(() => [])).filter(
    isDefaultContextTab,
  );
  await Promise.all(
    list.current.map(async (game) => {
      if (game.platform !== 'fab' || game.extra?.fabVerified !== true) return;
      const tab = tabs.find(
        (t) =>
          t.id != null &&
          !t.discarded &&
          t.status === 'complete' &&
          sameFabListing(t.url, game.url) &&
          (!t.pendingUrl || t.pendingUrl === t.url),
      );
      if (tab?.id == null) return;
      try {
        const [proof] = await browser.scripting.executeScript({
          target: { tabId: tab.id, frameIds: [0] },
          func: fabOwnedWhenSignedIn,
          args: [game.key],
        });
        if (proof?.frameId === 0 && proof.result === true) game.extra.owned = true;
      } catch {
        // A closed, restricted or navigating tab supplies no evidence.
      }
    }),
  );
  return list;
}

export const fabAdapter: StoreAdapter = {
  id: 'fab',
  displayName: 'Fab',
  accessGroup: 'fab',
  contentMatches: ['https://www.fab.com/*'],
  loginUrl: listing,
  listFallbackUrl: listing,
  claimMode: 'tab',
  loginStateFromDocument: fabLogin,
  list: async (ctx) =>
    syncFabOwnership(parseFab(await (await httpGet(ctx.fetch, listing, { credentials: 'omit' }, ctx.now)).text(), ctx.now)),
  parsers: { listing: parseFab },
};
