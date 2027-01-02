import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing';
import { refreshStoreLogin } from '@/core/loginRefresh';
import { getLoginState, recordLoginState } from '@/core/loginState';
import { openStore } from '@/core/openStore';
import { isDefaultContextTab, matchesStoreUrl, safeHttpsImageUrl } from '@/core/storeLinks';
import { getAdapter } from '@/core/registry';
import { createDefaults, getValue, setValue } from '@/core/storage';
import { readSteamLoginState } from '@/adapters/steam/list';
beforeEach(async () => { fakeBrowser.reset(); await browser.storage.local.set(createDefaults()); vi.spyOn(browser.permissions, 'contains').mockImplementation((async () => true) as any); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it('replaces stale signed-out state with fresh positive evidence', async () => {
 await recordLoginState('steam', false);
 vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 1 }] as any);
 vi.spyOn(browser.tabs, 'sendMessage').mockImplementation((async () => ({ login: true })) as any);
 expect((await refreshStoreLogin('steam')).login).toBe(true);
 expect((await getValue('loginState')).steam).toBe(true);
});
it('unknown or pre-install tabs clear stale negative state without asserting login', async () => {
 await recordLoginState('steam', false);
 vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 1 }] as any);
 vi.spyOn(browser.tabs, 'sendMessage').mockRejectedValue(new Error('no receiver'));
 expect((await refreshStoreLogin('steam')).login).toBeNull();
 expect((await getValue('loginState')).steam).toBeNull();
});
it('retains a fresh signed-out result', async () => {
 vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 1 }] as any);
 vi.spyOn(browser.tabs, 'sendMessage').mockImplementation((async () => ({ login: false })) as any);
 expect((await refreshStoreLogin('steam')).login).toBe(false);
});
it('serializes simultaneous updates for different stores', async () => {
 await Promise.all([recordLoginState('steam', true), recordLoginState('epic', false)]);
 expect(await getValue('loginState')).toMatchObject({ steam: true, epic: false });
});
it('does not label an unfinished Steam header as signed out', () => {
 document.body.innerHTML = '<div id="global_actions"></div>';
 expect(readSteamLoginState(document)).toBeNull();
});

it.each(['gog', 'fab', 'itch', 'primegaming'] as const)('uses the %s tab even if it predates permission', async platform => {
  const host = { gog: 'www.gog.com', fab: 'www.fab.com', itch: 'itch.io', primegaming: 'luna.amazon.com' }[platform];
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 4, url: 'https://' + host + '/' }] as any);
  const probe = vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([{ frameId: 0, result: true }] as any);
  await recordLoginState(platform, false);
  expect((await refreshStoreLogin(platform, false)).login).toBe(true);
  expect(probe).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 4, frameIds: [0] } }));
  expect((await getValue('loginState'))[platform]).toBe(true);
});

it('does not trust an itch creator page as the account authority', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 2, active: true, url: 'https://creator.itch.io/game' }] as any);
  const probe = vi.spyOn(browser.scripting, 'executeScript').mockClear();
  expect((await refreshStoreLogin('itch', false)).login).toBe(false);
  expect(probe).not.toHaveBeenCalled();
});

it.each(['itch', 'fab'] as const)('keeps recent %s confirmation when the account tab closes, without extending it', async platform => {
  const host = platform === 'itch' ? 'https://itch.io/games/free' : 'https://www.fab.com/';
  const now = vi.spyOn(Date, 'now').mockReturnValue(10000000);
  const tabs = vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as any);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', {status:503})));
  try {
    await recordLoginState(platform, true);
    now.mockReturnValue(10000000 + 10 * 60000);
    expect((await refreshStoreLogin(platform)).login).toBe(true);
    expect((await getValue('loginState'))[platform]).toBe(true);
    expect((await getValue('loginConfirmedAt'))[platform]).toBe(10000000);
    now.mockReturnValue(10000000 + 16 * 60000);
    expect((await refreshStoreLogin(platform)).login).toBeNull();
    await recordLoginState(platform, true);
    tabs.mockResolvedValue([{id: 9, active: true, url: host}] as any);
    vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([{frameId:0,result:false}] as any);
    expect((await refreshStoreLogin(platform)).login).toBe(false);
    expect((await getValue('loginState'))[platform]).toBe(false);
  } finally { now.mockRestore(); vi.unstubAllGlobals(); }
});

it.each(['primegaming', 'itch'] as const)('S-01: live listing === false supersedes 15-minute cached sign-in for %s', async platform => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(20_000_000);
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as any);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
  try {
    await recordLoginState(platform, true);
    now.mockReturnValue(20_000_000 + 5 * 60_000);
    expect((await refreshStoreLogin(platform, false)).login).toBe(false);
    expect((await getValue('loginState'))[platform]).toBe(false);
    expect((await getValue('loginConfirmedAt'))[platform]).toBeUndefined();
  } finally { now.mockRestore(); vi.unstubAllGlobals(); }
});

it.each(['gog', 'fab', 'itch', 'primegaming', 'fanatical', 'ubisoft'] as const)(
  'S-02: open %s tab returning null clears stale sign-in within 15-minute TTL',
  async platform => {
    const origin = new URL(getAdapter(platform)!.loginUrl).origin;
    const now = vi.spyOn(Date, 'now').mockReturnValue(30_000_000);
    vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 7, active: true, url: origin + '/' }] as any);
    vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([{ frameId: 0, result: null }] as any);
    vi.spyOn(browser.tabs, 'sendMessage').mockRejectedValue(new Error('no receiver'));
    try {
      await recordLoginState(platform, true);
      now.mockReturnValue(30_000_000 + 5 * 60_000);
      expect((await refreshStoreLogin(platform)).login).toBeNull();
      expect((await getValue('loginState'))[platform]).toBeNull();
    } finally { now.mockRestore(); }
  },
);

it.each([
  ['gog', { isLoggedIn: false }, 200],
  ['fab', { isAnonymous: true }, 200],
  ['fab', { detail: 'Authentication credentials were not provided.' }, 401],
] as const)('S-03: extension-origin %s storeSession negative response (%j) stays unknown', async (platform, body, status) => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as any);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })));
  try {
    expect((await refreshStoreLogin(platform)).login).toBeNull();
    expect((await getValue('loginState'))[platform]).toBeNull();
    const okBody = platform === 'gog' ? { isLoggedIn: true } : { isAnonymous: false };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(okBody, { status: 200 })));
    expect((await refreshStoreLogin(platform)).login).toBe(true);
  } finally { vi.unstubAllGlobals(); }
});

it('IIF-04: open Fab tab always probes in-tab storeSession so false overrides stale DOM true', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 1, active: true, url: 'https://www.fab.com/' },
    { id: 2, active: false, url: 'https://www.fab.com/listings/abc' },
  ] as any);
  const probe = vi
    .spyOn(browser.scripting, 'executeScript')
    .mockResolvedValueOnce([{ frameId: 0, result: null }] as any)
    .mockResolvedValueOnce([{ frameId: 0, result: true }] as any)
    .mockResolvedValueOnce([{ frameId: 0, result: false }] as any);
  vi.spyOn(browser.tabs, 'sendMessage').mockRejectedValue(new Error('no receiver'));
  const result = await refreshStoreLogin('fab');
  expect(result.login).toBe(false);
  expect(probe).toHaveBeenNthCalledWith(3, expect.objectContaining({ target: { tabId: 2, frameIds: [0] } }));
});

it('IIF-05 & S-05: subdomain itch verification prevents clearing backoff, empty tab.url is excluded, and sendMessage re-verifies origin', async () => {
  await setValue('itchVerificationUntil', Date.now() + 60_000);
  await recordLoginState('itch', true);
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 1, active: true, url: 'https://itch.io/games/free' },
    { id: 2, active: false, url: 'https://studio.itch.io/game', title: 'Just a moment...' },
  ] as any);
  expect((await refreshStoreLogin('itch')).verification).toBe(true);
  expect(await getValue('itchVerificationUntil')).toBeGreaterThan(Date.now());

  // No open tab while verification backoff is active reports verification instead of recent: true.
  await recordLoginState('itch', true);
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as any);
  const paused = await refreshStoreLogin('itch');
  expect(paused.verification).toBe(true);
  expect(paused).not.toHaveProperty('recent');

  // Tabs without url are excluded for sessionStores.
  await setValue('itchVerificationUntil', 0);
  await recordLoginState('itch', false);
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 9, active: true }] as any);
  const probe = vi.spyOn(browser.scripting, 'executeScript').mockClear();
  expect((await refreshStoreLogin('itch')).login).toBeNull();
  expect(probe).not.toHaveBeenCalled();

  // Origin re-check rejects a sendMessage reply after tab navigated to a creator subdomain.
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 10, active: true, url: 'https://itch.io/games/free' }] as any);
  vi.spyOn(browser.scripting, 'executeScript').mockResolvedValue([{ frameId: 0, result: null }] as any);
  vi.spyOn(browser.tabs, 'sendMessage').mockResolvedValue({ login: true } as any);
  vi.spyOn(browser.tabs, 'get').mockResolvedValue({ id: 10, url: 'https://creator.itch.io/game' } as any);
  expect((await refreshStoreLogin('itch')).login).toBeNull();
});

it('S-06: ignores incognito and non-default container tabs in refreshStoreLogin and openStore', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 1, active: true, incognito: true, url: 'https://www.gog.com/en/' },
    { id: 2, active: true, cookieStoreId: 'firefox-container-1', url: 'https://www.gog.com/en/' },
  ] as any);
  const probe = vi.spyOn(browser.scripting, 'executeScript').mockClear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
  try {
    expect((await refreshStoreLogin('gog')).login).toBeNull();
    expect(probe).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }

  const create = vi.spyOn(browser.tabs, 'create').mockResolvedValue({ id: 99 } as any);
  await openStore(getAdapter('itch')!);
  expect(create).toHaveBeenCalledWith({ url: 'https://itch.io/games/free' });
  expect(isDefaultContextTab({ incognito: false, cookieStoreId: 'firefox-default' })).toBe(true);
  expect(isDefaultContextTab({ incognito: true })).toBe(false);
  expect(isDefaultContextTab({ cookieStoreId: 'firefox-container-2' })).toBe(false);
});

it('S-10: serializes overlapping refreshStoreLogin calls per platform and awaits writes in getLoginState', async () => {
  let releaseFirst!: () => void;
  const gate = new Promise<void>((r) => { releaseFirst = r; });
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 3, active: true, url: 'https://store.steampowered.com/' }] as any);
  let call = 0;
  vi.spyOn(browser.tabs, 'sendMessage').mockImplementation(async () => {
    call++;
    if (call === 1) {
      await gate;
      return { login: false };
    }
    return { login: true };
  });
  const first = refreshStoreLogin('steam');
  const second = refreshStoreLogin('steam');
  releaseFirst();
  await Promise.all([first, second]);
  expect(await getLoginState('steam')).toBe(true);
});

it('S-20: openStore matches exact /login path, validates https, and focuses cross-window tabs', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([
    { id: 1, url: 'https://itch.io/login-help', windowId: 1 },
    { id: 2, url: 'https://itch.io/login?return=1', windowId: 5 },
  ] as any);
  const update = vi.spyOn(browser.tabs, 'update').mockResolvedValue({} as any);
  const focusWin = vi.spyOn(browser.windows, 'update').mockResolvedValue({} as any);
  await openStore(getAdapter('itch')!);
  expect(update).toHaveBeenCalledWith(2, { active: true });
  expect(focusWin).toHaveBeenCalledWith(5, { focused: true });

  await expect(openStore({ ...getAdapter('itch')!, loginUrl: 'javascript:alert(1)' })).rejects.toThrow();
  expect(safeHttpsImageUrl('http://tracker.example/x.png')).toBeUndefined();
  expect(safeHttpsImageUrl('https://user:pass@cdn.example/x.png')).toBeUndefined();
  expect(safeHttpsImageUrl('https://cdn.example:8443/x.png')).toBeUndefined();
  expect(safeHttpsImageUrl('https://cdn.example/x.png')).toBe('https://cdn.example/x.png');
  expect(matchesStoreUrl('https://sub.example.com/a', ['https://example.com/*.'])).toBe(false);
  expect(matchesStoreUrl('https://sub.example.com/a', ['https://*.example.com/*'])).toBe(true);
});
