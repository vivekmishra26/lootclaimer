import { browser } from 'wxt/browser';
import { readPrimeLoginState } from '@/adapters/primegaming/session';
import { fabLogin } from '@/adapters/fab/session';
import { itchPage, ITCH_VERIFY_MESSAGE } from '@/adapters/itch/session';
import { itchVerificationActive, verificationTitle } from '@/adapters/itch/verification';
import { getAdapter } from './registry';
import { recentlySignedIn, recordLoginState } from './loginState';
import { setValue } from './storage';
import { hasAccessFor } from './permissions';
import { giveawaySession } from './giveawaySession';
import { storeSession } from './storeSession';
import { isDefaultContextTab } from './storeLinks';
import type { PlatformId } from './types';

export const sessionStores = new Set<PlatformId>(['gog', 'fab', 'itch', 'primegaming', 'fanatical', 'ubisoft']);

async function readTab(
  id: number,
  platform: PlatformId,
  expectedOrigin?: string,
): Promise<boolean | 'verification' | null> {
  const target = { tabId: id, frameIds: [0] };
  if (platform === 'fanatical' || platform === 'ubisoft') {
    try {
      const [page] = await browser.scripting.executeScript({ target, func: giveawaySession });
      return typeof page?.result === 'boolean' ? page.result : null;
    } catch { return null; }
  }
  if (platform === 'itch' || platform === 'fab' || platform === 'primegaming') {
    try {
      // These functions are standalone so they also work before a content script is registered.
      const [page] =
        platform === 'itch'
          ? await browser.scripting.executeScript({ target, func: itchPage })
          : platform === 'primegaming'
            ? await browser.scripting.executeScript({ target, func: readPrimeLoginState })
            : await browser.scripting.executeScript({ target, func: fabLogin });
      if (page?.result === 'verification' || typeof page?.result === 'boolean') return page.result;
    } catch {
      /* Older browsers can still use the installed content script below. */
    }
  }
  if (platform === 'gog') {
    try {
      const [probe] = await browser.scripting.executeScript({
        target,
        func: storeSession,
        args: [platform, true],
      });
      if (typeof probe?.result === 'boolean') return probe.result;
    } catch {
      /* The tab may have navigated or lost permission. */
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const reply = (await Promise.race([
      browser.tabs.sendMessage(id, { target: 'content', action: 'refreshLoginState' }, { frameId: 0 }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 2000);
      }),
    ])) as { login?: unknown } | null;
    if (typeof reply?.login !== 'boolean') return null;
    if (expectedOrigin) {
      const current = await browser.tabs.get(id).catch(() => null);
      if (!current?.url || !current.url.startsWith(expectedOrigin + '/')) return null;
    }
    return reply.login;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const refreshChains = new Map<PlatformId, Promise<unknown>>();

export function refreshStoreLogin(platform: PlatformId, listing?: boolean | null) {
  const prev = refreshChains.get(platform) ?? Promise.resolve();
  const next = prev.then(() => runRefreshStoreLogin(platform, listing));
  refreshChains.set(platform, next.catch(() => {}));
  return next;
}

async function runRefreshStoreLogin(platform: PlatformId, listing?: boolean | null) {
  const adapter = getAdapter(platform);
  if (!adapter) throw new Error('Unknown store.');
  if (!(await hasAccessFor(adapter.accessGroup))) throw new Error(`Allow ${adapter.displayName} access first.`);
  const origin = new URL(adapter.loginUrl).origin;
  const rawTabs = (await browser.tabs.query({ url: adapter.contentMatches })).filter(
    (tab) => tab.id != null && !tab.discarded && isDefaultContextTab(tab),
  );
  // Check *.itch.io tabs solely for live verification challenges; never accept login state from subdomains.
  const subdomainVerifying =
    platform === 'itch' &&
    rawTabs.some((tab) => verificationTitle.test(tab.title?.trim() ?? ''));
  const tabs = rawTabs
    .filter(
      (tab) =>
        !sessionStores.has(platform) ||
        (Boolean(tab.url) && tab.url!.startsWith(origin + '/')),
    )
    .sort((a, b) => Number(b.active) - Number(a.active) || (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  const expectedOrigin = sessionStores.has(platform) ? origin : undefined;
  let login: boolean | null = null;
  let verifying = subdomainVerifying;
  let lastTabId: number | null = null;
  if (!verifying) {
    for (const tab of tabs.slice(0, 3)) {
      lastTabId = tab.id!;
      const result =
        (platform === 'itch' || platform === 'fab') && verificationTitle.test(tab.title?.trim() ?? '')
          ? 'verification'
          : await readTab(tab.id!, platform, expectedOrigin);
      if (result === 'verification') {
        verifying = true;
        break;
      }
      if (result !== null) {
        login = result;
        break;
      }
    }
  }
  if (verifying) {
    await recordLoginState(platform, null);
    return {
      login: null,
      verification: true,
      message:
        platform === 'itch'
          ? ITCH_VERIFY_MESSAGE
          : 'Complete verification in the Fab tab, then check sign-in again.',
    };
  }
  // Always probe the open Fab tab when available so a live session check overrides
  // either a stale sign-in button or a stale cached DOM avatar, while null keeps DOM evidence.
  const fabTabId = lastTabId ?? tabs[0]?.id ?? null;
  if (platform === 'fab' && fabTabId != null) {
    try {
      const [probe] = await browser.scripting.executeScript({
        target: { tabId: fabTabId, frameIds: [0] },
        func: storeSession,
        args: ['fab', true],
      });
      if (typeof probe?.result === 'boolean') login = probe.result;
    } catch {
      /* Keep the page evidence. */
    }
  }
  if (platform === 'itch' && login === true && !subdomainVerifying) {
    await setValue('itchVerificationUntil', 0);
  }
  if (platform === 'itch' && login === null && !tabs.length && listing !== false && await itchVerificationActive(Date.now())) {
    await recordLoginState(platform, null);
    return { login: null, verification: true, message: ITCH_VERIFY_MESSAGE };
  }
  // Firefox may partition extension-origin requests from signed-in store tabs.
  // Reuse recent evidence only when no tab is open and listing was inconclusive.
  if (login === null && sessionStores.has(platform) && listing == null && !tabs.length && await recentlySignedIn(platform)) {
    const message = adapter.claimMode === 'manual'
      ? `${adapter.displayName}: recently signed in. Open the store to check again.`
      : `${adapter.displayName}: recently signed in. The claim tab will check again.`;
    return { login: true, recent: true, message };
  }
  if (login === null && typeof listing === 'boolean') login = listing;
  if (login === null && !tabs.length && sessionStores.has(platform) && platform !== 'itch' && adapter.claimMode !== 'manual') {
    if ((await storeSession(platform, false)) === true) login = true;
  }
  await recordLoginState(platform, login);
  if (platform === 'ubisoft' && login === false) return {
    login, message: 'The Ubisoft Store widget shows signed out. Open the store, check the account icon, then check again. Public offers still sync.',
  };
  const message =
    login === true
      ? platform === 'primegaming'
        ? 'Signed in to Amazon Luna. Offer eligibility is checked separately.'
        : `${adapter.displayName}: sign-in detected.`
      : platform === 'itch'
        ? 'Open itch.io and choose Log in on the site. Leave that tab open during verification, then check sign-in again.'
        : platform === 'fab'
          ? 'Open Fab, sign in through Epic and wait for your account menu on www.fab.com. Keep that tab active and check again.'
          : login === false
            ? `${adapter.displayName}: signed out. Sign in in this browser profile, then check again.`
            : `${adapter.displayName}: sign-in could not be confirmed. Open the store in this browser profile, finish any challenge and check again.`;
  return { login, message };
}
