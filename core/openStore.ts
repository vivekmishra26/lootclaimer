import { browser } from 'wxt/browser';
import type { StoreAdapter } from './adapter';
import { verificationTitle } from '@/adapters/itch/verification';
import { isDefaultContextTab } from './storeLinks';

function safeLoginUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

function isItchLoginPath(rawUrl: string): boolean {
  try {
    return /^\/login(?:\/|$)/.test(new URL(rawUrl).pathname);
  } catch {
    return false;
  }
}

/** Focus an existing verification or account page without navigating it. */
export async function openStore(adapter: StoreAdapter) {
  const loginUrl = safeLoginUrl(adapter.loginUrl);
  if (!loginUrl) throw new Error('Invalid store URL.');
  if (['itch', 'fab', 'primegaming', 'fanatical', 'ubisoft'].includes(adapter.id)) {
    const origin = loginUrl.origin;
    const queryUrls = adapter.id === 'itch' ? ['https://itch.io/*', 'https://*.itch.io/*'] : [origin + '/*'];
    const tabs = (await browser.tabs.query({ url: queryUrls }))
      .filter((t) => t.id != null && !t.discarded && isDefaultContextTab(t))
      .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
    const existing =
      tabs.find((t) => verificationTitle.test(t.title?.trim() ?? '')) ??
      tabs.find(
        (t) =>
          Boolean(t.url?.startsWith(origin + '/')) &&
          (t.url?.split(/[?#]/)[0]?.replace(/\/$/, '') === adapter.loginUrl.replace(/\/$/, '') ||
            (adapter.id === 'itch' && Boolean(t.url && isItchLoginPath(t.url)))),
      );
    if (existing?.id != null) {
      await browser.tabs.update(existing.id, { active: true });
      if (existing.windowId != null) {
        await browser.windows.update(existing.windowId, { focused: true }).catch(() => {});
      }
      return;
    }
  }
  await browser.tabs.create({ url: loginUrl.href });
}

export function reuseStorePage(event: { preventDefault(): void }, adapter: StoreAdapter) {
  if (!['itch', 'fab', 'primegaming', 'fanatical', 'ubisoft'].includes(adapter.id)) return;
  const loginUrl = safeLoginUrl(adapter.loginUrl);
  if (!loginUrl) {
    event.preventDefault();
    return;
  }
  event.preventDefault();
  void openStore(adapter).catch(() => window.open(loginUrl.href, '_blank', 'noopener,noreferrer'));
}
