import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { browser } from 'wxt/browser';
import { createDefaults } from '@/core/storage';

let installed: (details: { reason: 'install' | 'update' }) => Promise<void>;
let receive: (message: unknown, sender: any, response: (r: any) => void) => unknown;
let live: Map<number, any>;
let next: number;
let peak: number;
let leases: Map<number, any>;
const game = (key: string) => ({ platform: 'steam', key, title: key, url: `https://store.steampowered.com/app/${key}/` });
const popup = () => ({ id: browser.runtime.id, url: browser.runtime.getURL('/popup.html') });
const send = (action: string, data?: unknown, sender = popup()) => new Promise<any>(resolve => receive({ target: 'background', action, data }, sender, resolve));

async function report(kind: string) {
  const sender = { ...popup(), tab: { id: 1 }, url: game('1').url, frameId: 0, documentId: 'doc-1' };
  const assignment = await send('claimTabReady', undefined, sender as any);
  expect(assignment?.attempt).toBeTruthy();
  leases.set(1, { attempt: assignment.attempt, url: game('1').url });
  return send('claimReport', { platform: 'steam', gameKey: '1', attempt: assignment.attempt, outcome: { kind, ...(kind === 'needs-user' ? { reason: 'captcha' } : {}) } }, sender as any);
}

beforeEach(async () => {
  vi.resetModules(); fakeBrowser.reset(); vi.useFakeTimers(); vi.setSystemTime(1_000_000);
  live = new Map(); leases = new Map(); next = 1; peak = 0;
  vi.spyOn(browser.runtime.onInstalled, 'addListener').mockImplementation(fn => { installed = fn as typeof installed; });
  vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation(fn => { receive = fn as any; });
  vi.spyOn(browser.tabs, 'create').mockImplementation(async props => {
    const tab = { id: next++, url: props.url, windowId: 1 }; live.set(tab.id, tab); peak = Math.max(peak, live.size); return tab as any;
  });
  vi.spyOn(browser.tabs, 'sendMessage').mockImplementation((async (id: number) => leases.get(id)) as any);
  vi.spyOn(browser.windows, 'update').mockImplementation((async () => ({})) as any);
  vi.spyOn(browser.tabs, 'query').mockImplementation(async () => [...live.values()]);
  vi.spyOn(browser.tabs, 'get').mockImplementation(async id => { if (!live.has(id)) throw new Error('missing'); return live.get(id); });
  vi.spyOn(browser.tabs, 'update').mockImplementation(async (id: any, props: any) => { Object.assign(live.get(id), props); return live.get(id); });
  vi.spyOn(browser.tabs, 'remove').mockImplementation(async ids => { for (const id of [ids].flat()) live.delete(id); });
  vi.spyOn(browser.permissions.onAdded, 'addListener').mockImplementation(() => {});
  vi.spyOn(browser.permissions.onRemoved, 'addListener').mockImplementation(() => {});
  vi.spyOn(browser.permissions, 'contains').mockImplementation((async () => true) as any);
  vi.stubGlobal('defineBackground', (fn: any) => fn);
  await browser.storage.local.set({ ...createDefaults(), games: { steam: { current: [game('1'), game('2')], upcoming: [], fetchedAt: Date.now() } } });
  const mod = await import('@/entrypoints/background');
  if (typeof mod.default === 'function') (mod.default as any)();
  else (mod.default as any).main();
  await vi.advanceTimersByTimeAsync(0);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('background live-tab ownership', () => {
  it('keeps the second claim blocked after the first tab hard cap', async () => {
    await send('claimAll', { games: [{ platform: 'steam', gameKey: '1' }, { platform: 'steam', gameKey: '2' }] });
    await vi.advanceTimersByTimeAsync(181_500);
    console.log('timeout regression live tabs:', [...live.keys()], 'peak:', peak);
    expect(peak).toBe(1);
    expect(live.size).toBe(1);
  });
  it('does not release the tab lock for human intervention', async () => {
    await send('claimAll', { games: [{ platform: 'steam', gameKey: '1' }, { platform: 'steam', gameKey: '2' }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(await report('needs-user')).toEqual({ ok: true });
    expect(((await browser.storage.local.get('claimState')).claimState as { paused: boolean }).paused).toBe(true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(peak).toBe(1);
  });
});

it.each(['rejected', 'delayed'])('retains ownership during %s removal', async mode => {
  await send('claimAll', { games: [{ platform: 'steam', gameKey: '1' }, { platform: 'steam', gameKey: '2' }] });
  await vi.advanceTimersByTimeAsync(0);
  vi.mocked(browser.tabs.remove).mockImplementation(async () => {
    if (mode === 'rejected') throw new Error('remove failed');
    await new Promise<void>(resolve => setTimeout(resolve, 5000));
    live.delete(1);
  });
  void report('claimed');
  await vi.advanceTimersByTimeAsync(1500);
  expect(peak).toBe(1);
});
it('serializes redemption with a normal claim', async () => {
  await send('claimOne', { platform: 'steam', gameKey: '1' });
  await vi.advanceTimersByTimeAsync(0);
  await browser.storage.local.set({ pendingRedemptions: [{ id: 'code-1', title: 'Code game', store: 'gog', code: 'TEST-ONLY', url: 'https://www.gog.com/en/redeem', addedAt: Date.now() }] });
  await send('retryPending', { id: 'code-1' });
  expect(peak).toBe(1);
});

it('rejects claims and controls from store tabs, and mismatched reports', async () => {
  const sender = { ...popup(), tab: { id: 44 }, url: game('1').url, frameId: 0 } as any;
  expect((await send('claimOne', { platform: 'steam', gameKey: '1' }, sender)).error).toContain('Untrusted');
  expect((await send('queueControl', { action: 'resume' }, sender)).error).toContain('Untrusted');
  await send('claimOne', { platform: 'steam', gameKey: '1' });
  expect(await send('claimReport', { platform: 'steam', gameKey: '2', attempt: 'wrong', outcome: { kind: 'claimed' } }, sender)).toEqual({ ok: false });
  expect((await send('claimReport', { platform: 'steam', gameKey: '2', attempt: 'wrong', outcome: { kind: 'claimed' } }, { ...sender, frameId: undefined })).error).toContain('Untrusted');
  expect((await browser.storage.local.get('claimed')).claimed).toEqual({});
});
it('rejects a known signed-out individual claim without creating a tab', async () => {
 await browser.storage.local.set({ loginState: { steam: false } });
 expect((await send('claimOne', { platform: 'steam', gameKey: '1' })).error).toContain('sign in');
 expect(live.size).toBe(0);
});
it('rejects a signed-out bulk request atomically', async () => {
 await browser.storage.local.set({ loginState: { steam: false } });
 expect((await send('claimAll', { games: [{ platform: 'steam', gameKey: '1' }, { platform: 'steam', gameKey: '2' }] })).error).toContain('sign in');
 expect(live.size).toBe(0);
});

it('refuses an entire bulk request after an offer disappears', async () => {
  const response = await send('claimAll', { games: [{ platform: 'steam', gameKey: '1' }, { platform: 'steam', gameKey: 'gone' }] });
  expect(response.error).toMatch(/offers changed/);
  expect(live.size).toBe(0);
});
it('rejects an expired offer before opening a task tab', async () => {
  await browser.storage.local.set({ games: { steam: { current: [{ ...game('1'), endDate: new Date(Date.now() - 1).toISOString() }] } } });
  expect((await send('claimOne', { platform: 'steam', gameKey: '1' })).error).toMatch(/no longer available/);
  expect(live.size).toBe(0);
});

it('only the popup may skip and a loading tab receives closure instructions without a game', async () => {
  await send('claimAll', { games: [{platform:'steam',gameKey:'1'}, {platform:'steam',gameKey:'2'}] });
  const {claimState} = await browser.storage.local.get('claimState') as any;
  const sender = {...popup(),tab:{id:1},url:game('1').url,frameId:0,documentId:'one'} as any;
  const request = {action:'skip', token:claimState.skipToken};
  expect((await send('queueControl', request, sender)).error).toContain('Untrusted');
  expect(await send('queueControl',request)).toEqual({ok:true});
  const reply = await send('claimTabReady', undefined, sender);
  expect(reply).toMatchObject({game:null,skipOnly:true});
  leases.set(1,{attempt:reply.attempt,url:sender.url});
  await send('skipTabReady',{attempt:reply.attempt},sender);
  expect(live.size).toBe(0);
  await vi.advanceTimersByTimeAsync(1500);
  expect(live.get(2)?.url).toBe(game('2').url);
  const state = await browser.storage.local.get(['claimState','library']) as any;
  expect(state.claimState).toMatchObject({current:'2',done:1,skippedCount:1});
  expect(state.library).toEqual([]);
  expect(peak).toBe(1);
});

it.each(['priced', 'not-found', 'unavailable-region', 'failed', 'unconfirmed'])(
  'removes %s offers from the badge, bulk and scheduled claims until a deliberate retry',
  async (kind) => {
    const item = { platform: 'steam', gameKey: '1' };
    expect(await send('claimOne', item)).toEqual({ started: true });
    expect(await report(kind)).toEqual({ ok: true });
    const { getState } = await import('@/core/storage');
    const { unclaimedCount, classifyGame } = await import('@/core/gameView');
    const { filterClaimable } = await import('@/core/runner');
    const state = await getState();
    const games = state.games.steam!.current;
    const view = classifyGame(games[0]!, state, Date.now());
    expect(view.state).toBe('review');
    expect(unclaimedCount(state)).toBe(1);
    expect(filterClaimable('steam', state, games, Date.now()).claimable).toEqual([games[1]]);
    expect(state.library).toHaveLength(0);
    expect(await send('claimAll', { games: [item] })).toHaveProperty('error');
    expect(await send('claimOne', item)).toHaveProperty('error');
    const id = 'claim:steam:1';
    expect(await send('retryClaim', { id, token: 'stale' })).toHaveProperty('error');
    expect(live.size).toBe(0);
    expect(await send('retryClaim', { id, token: view.review?.token })).toEqual({ started: true });
    expect((await getState()).claimState.pending).toBe(1);
  },
);

it('retries a scheduled run that collided with a manual scan', async () => {
  const {ALARM_PERIODIC, ALARM_OFFLINE_RETRY} = await import('@/core/constants');
  const runner = await import('@/core/runner');
  const lock = vi.spyOn(runner,'runChecks').mockResolvedValueOnce({skippedBecauseRunning:true} as any);
  const create = vi.spyOn(browser.alarms,'create');
  await fakeBrowser.alarms.onAlarm.trigger({name:ALARM_PERIODIC,scheduledTime:Date.now()});
  await vi.advanceTimersByTimeAsync(0);
  expect(lock).toHaveBeenCalled();
  expect(create).toHaveBeenCalledWith(ALARM_OFFLINE_RETRY,{delayInMinutes:2});
});

it('does not let a recent manual scan suppress startup after a missed automatic check', async () => {
  const runner = await import('@/core/runner');
  const run = vi.spyOn(runner,'runChecks').mockResolvedValueOnce({message:'Done'} as any);
  await browser.storage.local.set({enabled:{steam:true},lastRun:{at:Date.now()},lastScheduledAt:null,
    settings:{...createDefaults().settings,autoClaim:true},gracePending:false});
  await fakeBrowser.runtime.onStartup.trigger();
  await vi.advanceTimersByTimeAsync(0);
  expect(run).toHaveBeenCalledWith(expect.objectContaining({automatic:true,listOnly:false}),expect.anything());
});

it('uses the same eligible subset of nine stores for Claim All and scheduled filtering', async () => {
  const { classifyGame } = await import('@/core/gameView');
  const { filterClaimable } = await import('@/core/runner');
  const { PLATFORM_IDS } = await import('@/core/types');
  const state = createDefaults();
  const hosts = {
    steam: 'store.steampowered.com/app/1/', epic: 'store.epicgames.com/en-US/p/test',
    indiegala: 'freebies.indiegala.com/test', primegaming: 'luna.amazon.com/claims/home',
    itch: 'example.itch.io/test', fab: 'www.fab.com/listings/test',
    gog: 'www.gog.com/en/', fanatical: 'www.fanatical.com/en/game/test', ubisoft: 'store.ubisoft.com/us/free-games',
  };
  const offers = PLATFORM_IDS.map(platform => ({
    platform, key: '1', title: 'Test', url: 'https://' + hosts[platform],
    extra: { canClaim: true, unknownEligibility: false, claimedInLuna: false, itchGiveaway: true, fabVerified: true },
  }));
  for (const offer of offers) {
    state.enabled[offer.platform] = true;
    state.loginState[offer.platform] = true;
    state.games[offer.platform] = { current: [offer], upcoming: [], fetchedAt: Date.now() };
  }
  await browser.storage.local.set(state);
  const manual = offers.filter(g => classifyGame(g, state, Date.now()).state === 'claimable');
  const automatic = offers.flatMap(g => filterClaimable(g.platform, state, [g], Date.now()).claimable);
  expect(automatic).toEqual(manual);
  expect(manual.map(g => g.platform).sort()).toEqual(['epic','fab','indiegala','itch','primegaming','steam']);
  const games = manual.map(g => ({ platform: g.platform, gameKey: g.key }));
  expect(await send('claimAll', { games })).toMatchObject({ started: true, count: 6 });
  await vi.advanceTimersByTimeAsync(0);
  expect(peak).toBe(1);
});

it('Q-03: restores human hold when queueContinue is rejected by the tab', async () => {
  await send('claimOne', { platform: 'steam', gameKey: '1' });
  await vi.advanceTimersByTimeAsync(0);
  expect(await report('needs-user')).toEqual({ ok: true });
  vi.mocked(browser.tabs.sendMessage).mockImplementation((async (_id: number, msg: any) =>
    msg?.action === 'queueContinue' ? { ok: false } : leases.get(_id)) as any);
  const res = await send('queueControl', { action: 'continue' });
  expect(res.error).toContain('did not respond');
  const { claimState } = await browser.storage.local.get('claimState') as any;
  expect(claimState.paused).toBe(true);
  expect(claimState.phase).toBe('human');
});

it('Q-06: pauses cleanly if redemption record vanishes before claimTabReady and checks permission on retryClaim', async () => {
  await browser.storage.local.set({
    pendingRedemptions: [{ id: 'r1', title: 'GOG Key', store: 'gog', code: 'TEST-CODE', url: '', addedAt: 1 }],
  });
  expect(await send('retryPending', { id: 'r1' })).toEqual({ ok: true });
  await vi.advanceTimersByTimeAsync(0);
  await browser.storage.local.set({ pendingRedemptions: [] });
  const sender = { ...popup(), tab: { id: 1 }, url: 'https://www.gog.com/en/redeem', frameId: 0, documentId: 'doc-1' } as any;
  expect(await send('claimTabReady', undefined, sender)).toBeNull();
  const { claimState } = await browser.storage.local.get('claimState') as any;
  expect(claimState.paused).toBe(true);
});

it('Q-14: claimNow honors autoClaim=false', async () => {
  const runner = await import('@/core/runner');
  const spy = vi.spyOn(runner, 'runChecks').mockResolvedValueOnce({ message: 'ok', ok: 1, failed: 0, claimed: 0, at: 1, errorKinds: {}, listedGames: [] } as any);
  await browser.storage.local.set({ settings: { ...createDefaults().settings, autoClaim: false } });
  expect(await send('claimNow')).toEqual({ started: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(spy).toHaveBeenCalledWith(expect.objectContaining({ listOnly: true }), expect.anything());
});

it('S-09: rejects inactive, non-default context, and gaming.amazon.com reportLoginState messages', async () => {
  const base = { id: browser.runtime.id, frameId: 0, url: 'https://store.steampowered.com/app/1/' };
  expect(await send('reportLoginState', { platform: 'steam', login: false }, { ...base, tab: { id: 9, active: false } } as any)).toEqual({ ok: false });
  expect(await send('reportLoginState', { platform: 'steam', login: true }, { ...base, tab: { id: 9, active: true, incognito: true } } as any)).toEqual({ ok: false });
  expect(await send('reportLoginState', { platform: 'steam', login: true }, { ...base, tab: { id: 9, active: true, cookieStoreId: 'firefox-container-1' } } as any)).toEqual({ ok: false });
  expect(await send('reportLoginState', { platform: 'primegaming', login: true }, { ...base, url: 'https://gaming.amazon.com/home', tab: { id: 9, active: true } } as any)).toEqual({ ok: false });
  expect((await browser.storage.local.get('loginState')).loginState ?? {}).toEqual({});
});

it('PG-07/PG-16: forwards only whitelisted redeem notes and requires string attempt on redeemReport', async () => {
  await browser.storage.local.set({
    pendingRedemptions: [{ id: 'r1', title: 'GOG Key', store: 'gog', code: 'SECRET-KEY-1234', url: '', addedAt: 1 }],
  });
  await send('retryPending', { id: 'r1' });
  await vi.advanceTimersByTimeAsync(0);
  const sender = { ...popup(), tab: { id: 1 }, url: 'https://www.gog.com/en/redeem', frameId: 0, documentId: 'd1' } as any;
  const ready = await send('claimTabReady', undefined, sender);
  expect(await send('redeemReport', { id: 'r1', ok: false, attempt: 123, note: 'raw untrusted' }, sender)).toEqual({ ok: false });
  expect(await send('redeemReport', { id: 'r1', ok: false, attempt: ready.attempt, note: 'GOG rejected the code (used, invalid or expired)' }, sender)).toEqual({ ok: true });
  const saved = (await browser.storage.local.get('pendingRedemptions')).pendingRedemptions as any[];
  expect(saved[0].note).toBe('GOG rejected the code (used, invalid or expired)');
  const log = (await browser.storage.local.get('activityLog')).activityLog as any[];
  expect(JSON.stringify(log)).not.toContain('SECRET-KEY-1234');
  expect(JSON.stringify(log)).toContain('Code redemption unconfirmed');
});

it('S-13: retryStore allows granted disabled store in list-only mode', async () => {
  const runner = await import('@/core/runner');
  const spy = vi.spyOn(runner, 'runChecks').mockResolvedValueOnce({ message: 'Checked 1 store.', ok: 1, failed: 0, claimed: 0, at: 1, errorKinds: {}, listedGames: [] } as any);
  await browser.storage.local.set({ enabled: { steam: false } });
  const res = await send('retryStore', { platform: 'steam' });
  expect(res).toMatchObject({ started: true });
  expect(spy).toHaveBeenCalledWith(expect.objectContaining({ listOnly: true }), expect.anything());
});

it('S-17: saveSettings merges partial patches atomically and normalizes invalid fields', async () => {
  await send('saveSettings', { patch: { skipMature: true } });
  await send('saveSettings', { patch: { listOnly: true, claimHour: 99 } });
  const { settings } = await browser.storage.local.get('settings') as any;
  expect(settings.skipMature).toBe(true);
  expect(settings.listOnly).toBe(true);
  expect(settings.claimHour).toBe(10);
});

it('Q-02: tabs.onRemoved waits for startup ready before advancing the queue', async () => {
  vi.resetModules();
  fakeBrowser.reset();
  let resolveMigration!: () => void;
  let onRemoved!: () => void;
  const tabCreate = vi.fn(async (props: any) => ({ id: 99, url: props.url, windowId: 1 }));
  vi.spyOn(browser.tabs, 'onRemoved', 'get').mockReturnValue({
    addListener: (fn: any) => { onRemoved = fn; },
    removeListener: () => {},
  } as any);
  vi.spyOn(browser.tabs, 'create').mockImplementation(tabCreate as any);
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as any);
  vi.spyOn(browser.runtime.onInstalled, 'addListener').mockImplementation(fn => { installed = fn as typeof installed; });
  vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation(() => {});
  const storageMod = await import('@/core/storage');
  vi.spyOn(storageMod, 'runMigrations').mockImplementationOnce(
    () => new Promise(resolve => { resolveMigration = () => resolve(createDefaults()); }),
  );
  const { emptyQueue } = await import('@/core/queueRecovery');
  await browser.storage.local.set({
    ...createDefaults(),
    games: { steam: { current: [game('2')], upcoming: [], fetchedAt: 1 } },
    durableQueue: {
      ...emptyQueue(),
      waiting: [{ id: 'claim:steam:2', kind: 'claim', platform: 'steam', title: '2', game: game('2'), queueId: 'q2' }],
    },
  });
  const mod = await import('@/entrypoints/background');
  if (typeof mod.default === 'function') (mod.default as any)();
  else (mod.default as any).main();
  onRemoved();
  await Promise.resolve();
  expect(tabCreate).not.toHaveBeenCalled();
  resolveMigration();
  await vi.advanceTimersByTimeAsync(10);
  expect(tabCreate).toHaveBeenCalledTimes(1);
});

it('opens local setup once on installation and leaves it closed on update', async () => {
  await installed({ reason: 'update' });
  expect(live.size).toBe(0);
  await installed({ reason: 'install' });
  expect([...live.values()].map(tab => tab.url)).toEqual([browser.runtime.getURL('/welcome.html')]);
  await installed({ reason: 'update' });
  await installed({ reason: 'install' });
  expect(live.size).toBe(1);
  expect(await browser.storage.local.get('settings')).toMatchObject({ settings: { autoClaim: false } });
});
