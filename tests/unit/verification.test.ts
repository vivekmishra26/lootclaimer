import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Window } from 'happy-dom';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing';
import { fabLogin } from '@/adapters/fab/session';
import { claimItchPage } from '@/adapters/itch/claim.content';
import { itchAdapter } from '@/adapters/itch';
import { listItch } from '@/adapters/itch/list';
import { refreshStoreLogin } from '@/core/loginRefresh';
import { openStore } from '@/core/openStore';
import { getValue } from '@/core/storage';

const ctx = { now: () => 1000, sleep: vi.fn(), bringToFront: vi.fn() };
beforeEach(() => {
  fakeBrowser.reset();
  vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => true);
  vi.spyOn(browser.tabs, 'query').mockImplementation(async () => []);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.title = '';
});

it('recognizes signed-in Fab hydration and rejects a nil anonymous uid', () => {
  const render = (result: object) => {
    const data = { initialState: { api: { '/i/users/me': { result } } } };
    const doc = new Window({ url: 'https://www.fab.com/' }).document as unknown as Document;
    doc.body.innerHTML =
      '<script id="js-json-data-prefetched-data" type="application/json">' + JSON.stringify(data) + '</script>';
    return fabLogin(doc);
  };
  expect(render({ isAnonymous: false })).toBe(true);
  expect(render({ isAnonymous: true })).toBe(false);
  expect(render({ uid: '00000000-0000-0000-0000-000000000000', displayName: 'Anonymous' })).toBeNull();
});

it('follows the live Fab menu after Epic redirects without relying on the old anonymous document', () => {
  const doc = new Window({ url: 'https://www.fab.com/' }).document as unknown as Document;
  doc.body.innerHTML =
    '<nav><button class="fabkit-Avatar-root fabkit-Avatar--interactive" aria-label="Sign in"></button></nav>' +
    '<script id="js-json-data-prefetched-data">{"/i/users/me":{"isAnonymous":true}}</script>';
  expect(fabLogin(doc)).toBe(false);
  const button = doc.querySelector('button')!;
  button.removeAttribute('aria-label');
  button.setAttribute('aria-haspopup', 'menu');
  expect(fabLogin(doc)).toBe(true);
  doc.title = 'Just a moment...';
  expect(fabLogin(doc)).toBeNull();
});

it('reads the next Fab page when the first one is inconclusive and skips an unnecessary API request', async () => {
  vi.mocked(browser.tabs.query).mockResolvedValue([
    { id: 1, active: true, url: 'https://www.fab.com/' },
    { id: 2, url: 'https://www.fab.com/limited-time-free' },
  ] as any);
  const probe = vi
    .spyOn(browser.scripting, 'executeScript')
    .mockResolvedValueOnce([{ frameId: 0, result: null }] as any)
    .mockResolvedValueOnce([{ frameId: 0, result: true }] as any)
    .mockResolvedValueOnce([{ frameId: 0, result: null }] as any);
  vi.spyOn(browser.tabs, 'sendMessage').mockImplementation(async () => null);
  expect((await refreshStoreLogin('fab')).login).toBe(true);
  expect(probe).toHaveBeenCalledTimes(3);
  expect(probe).toHaveBeenNthCalledWith(3, expect.objectContaining({ target: { tabId: 2, frameIds: [0] } }));
});

it('never requests the itch homepage or navigates a verification tab when asked to check login', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect((await refreshStoreLogin('itch')).login).toBeNull();
  vi.mocked(browser.tabs.query).mockResolvedValue([
    { id: 4, url: 'https://itch.io/login', title: 'Just a moment...' },
  ] as any);
  expect((await refreshStoreLogin('itch', false)).verification).toBe(true);
  const update = vi.spyOn(browser.tabs, 'update').mockResolvedValue({} as any);
  await openStore(itchAdapter);
  expect(update).toHaveBeenCalledWith(4, { active: true });
  await expect(listItch({ now: 1, fetch })).rejects.toThrow(/verification/);
  expect(fetch).not.toHaveBeenCalled();
});

it('backs off when a verification page arrives in place of the free games', async () => {
  const fetch = vi.fn(async () => new Response('<title>Just a moment...</title>'));
  await expect(listItch({ now: 1, fetch })).rejects.toThrow(/verification/);
  await expect(listItch({ now: 2000, fetch })).rejects.toThrow(/verification/);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.mocked(browser.tabs.query).mockResolvedValue([{ id: 4, url: 'https://itch.io/games/free' }] as any);
  vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([{ frameId: 0, result: true }] as any);
  await refreshStoreLogin('itch');
  expect(await getValue('itchVerificationUntil')).toBe(0);
});

it('pauses before clicking anything on an itch verification document', async () => {
  document.body.innerHTML = '<form id="challenge-form"><button>Download or claim</button></form>';
  const click = vi.spyOn(document.querySelector('button')!, 'click');
  expect(await claimItchPage(ctx, document)).toEqual({ kind: 'needs-user', reason: 'security-check' });
  expect(click).not.toHaveBeenCalled();
  expect(ctx.sleep).not.toHaveBeenCalled();
});
