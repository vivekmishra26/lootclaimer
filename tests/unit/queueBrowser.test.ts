import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing';
import { queueProgress, claimJob, inspectTask, matchesStoreUrl, queueTarget, redeemJob } from '@/core/queueBrowser';
import { claimFetch } from '@/core/contentBridge';
import { sendQueueMessage } from '@/core/messaging';
import type { ContentCtx } from '@/core/types';
import { emptyQueue, type ActiveJob } from '@/core/queueRecovery';

beforeEach(() => fakeBrowser.reset());
afterEach(() => vi.restoreAllMocks());
const a: ActiveJob = { job: claimJob({ platform: 'steam', key: '1', title: 'Test', url: 'https://store.steampowered.com/app/1/' }), attempt: 'attempt', tabId: 9, phase: 'running', url: 'https://store.steampowered.com/app/1/', deadline: 180000, issued: true };
it('requires a document lease, not just a matching tab ID and store host', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 9, url: a.url }] as any);
  vi.spyOn(browser.tabs, 'sendMessage').mockResolvedValue({ attempt: 'other', url: a.url } as any);
  expect(await inspectTask(a)).toBe('unknown');
  vi.mocked(browser.tabs.sendMessage).mockResolvedValue({ attempt: 'attempt', url: a.url } as any);
  expect(await inspectTask(a)).toBe('owned');
  vi.mocked(browser.tabs.query).mockResolvedValue([{ id: 9, url: a.url, pendingUrl: 'https://store.steampowered.com/account/' }] as any);
  expect(await inspectTask(a)).toBe('unknown');
  vi.mocked(browser.tabs.query).mockRejectedValue(new Error('unavailable'));
  await expect(inspectTask(a)).rejects.toThrow();
});
it('only successful tab enumeration can establish absence', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as any);
  expect(await inspectTask(a)).toBe('absent');
});
it('validates HTTPS store hosts, credentials, ports and wildcard boundaries', () => {
  expect(matchesStoreUrl('https://foo.itch.io/game', ['https://*.itch.io/*'])).toBe(true);
  for (const url of ['https://itch.io.evil.test/game', 'http://itch.io/game', 'https://user:pass@itch.io/game', 'https://itch.io:8443/game']) expect(matchesStoreUrl(url, ['https://*.itch.io/*'])).toBe(false);
});
it('never copies a redemption code into its queued job or target URL', async () => {
  const item = { id: 'opaque-id', title: 'Test', store: 'gog', code: 'SECRET-TEST-CODE', url: 'https://evil.test/?code=SECRET-TEST-CODE', addedAt: 0 };
  await browser.storage.local.set({ pendingRedemptions: [item] });
  vi.spyOn(browser.permissions, 'contains').mockImplementation((async () => true) as any);
  const job = redeemJob(item.id, item.title);
  const target = await queueTarget(job);
  expect(target).toEqual({ url: 'https://www.gog.com/en/redeem' });
  expect(JSON.stringify({ job, target })).not.toContain(item.code);
});
it('captures Retry-After from a claim response without retrying it', async () => {
  const ctx: ContentCtx = { now: Date.now, sleep: async () => {}, bringToFront: async () => {} };
  const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 429, headers: { 'Retry-After': '120' } }));
  await claimFetch(ctx, fetcher)('https://store.test');
  expect(ctx.rateLimit).toEqual({ retryAfter: '120' }); expect(fetcher).toHaveBeenCalledTimes(1);
});
it('surfaces missing responses, remote errors, and transport errors', async () => {
  const send = vi.spyOn(browser.runtime, 'sendMessage');
  send.mockResolvedValue(undefined); await expect(sendQueueMessage({ target: 'background', action: 'claimAll' })).rejects.toThrow('No response');
  send.mockResolvedValue({ error: 'storage unavailable' } as any); await expect(sendQueueMessage({ target: 'background', action: 'queueControl' })).rejects.toThrow('storage unavailable');
  send.mockRejectedValue(new Error('disconnected')); await expect(sendQueueMessage({ target: 'background', action: 'claimOne' })).rejects.toThrow('disconnected');
  expect(send).toHaveBeenCalledTimes(3);
});

it('keeps legacy offers needing review beyond ten results and suppresses expiry reminders', async () => {
  const { createDefaults } = await import('@/core/storage');
  const { classifyGame } = await import('@/core/gameView');
  const { expiryPlan } = await import('@/core/expiry');
  const state = createDefaults();
  const record = emptyQueue();
  const game = { key: 'old', title: 'Old', platform: 'epic' as const,
    url: 'https://store.epicgames.com/en-US/p/old', endDate: new Date(60000).toISOString() };
  for (let i = 0; i < 12; i++) {
    record.history.push({ job: claimJob({ ...game, key: String(i) }), at: 100 - i, result: 'claimed' });
  }
  record.history.push({ job: claimJob(game), result: 'failed', at: 20,
    detail: 'The item is not confirmed free. No paid checkout is allowed.' });
  state.claimState = queueProgress(record);
  state.games.epic = { current: [game], upcoming: [], fetchedAt: 500 };
  state.enabled.epic = true;
  expect(state.claimState.results).toHaveLength(10);
  expect(classifyGame(game, state, 500).review?.cause).toBe('priced');
  expect(expiryPlan(state, 500, []).due).toHaveLength(0);
  expect(classifyGame({ ...game, startDate: 'invalid' }, state, 500).state).toBe('inactive');
  const next = { ...game, startDate: game.endDate, endDate: new Date(130000).toISOString() };
  expect(classifyGame(next, state, 70000).state).toBe('claimable');
  state.claimed.epic = { old: 1 };
  expect(classifyGame(game, state, 500).state).toBe('in-library');
});

it('requires the committed staging marker and refuses a tab navigating away', async () => {
  const stage = { ...a, phase: 'staged' as const, issued: false };
  const marker = browser.runtime.getURL('/queue-stage.html') + '#' + stage.attempt;
  const tabs = vi.spyOn(browser.tabs, 'query');
  for (const tab of [
    { url: 'about:blank', pendingUrl: marker },
    { url: marker, pendingUrl: 'https://example.org/' },
    { url: marker + '-other' },
  ]) {
    tabs.mockResolvedValue([{ id: stage.tabId, ...tab }] as any);
    expect(await inspectTask(stage)).toBe('unknown');
  }
  tabs.mockResolvedValue([{ id: stage.tabId, url: marker }] as any);
  expect(await inspectTask(stage)).toBe('owned');
});

it('allows listing during normal claim spacing but respects a persisted server cooldown', async () => {
  const {coordinator, queueFetch} = await import('@/core/queueBrowser');
  const record = {...emptyQueue(),retryAt:Date.now()+60000};
  vi.spyOn(coordinator,'snapshot').mockReturnValue(record);
  const request = vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('ok'));
  await queueFetch('https://store.test');
  expect(request.mock.calls[0]?.[1]?.signal).toBeTruthy();
  record.failures = 1;
  await expect(queueFetch('https://store.test')).rejects.toThrow(/paused/);
  expect(request).toHaveBeenCalledTimes(1);
});
it('recognizes ownership before checking whether an automatic offer is still listed', async () => {
  const { createDefaults } = await import('@/core/storage');
  await browser.storage.local.set({...createDefaults(),claimed:{steam:{'1':1}}});
  expect(await queueTarget({...a.job,automatic:true})).toEqual({alreadyOwned:true});
});

it.each(['gog', 'steam'] as const)('rechecks automatic redemption preferences for %s without losing the code', async store => {
  const { createDefaults } = await import('@/core/storage');
  const state = createDefaults();
  const source = store === 'steam' ? 'indiegala' : 'primegaming';
  state.enabled[source] = true;
  state.settings.autoClaim = true;
  state.settings.extras.steamKeys = true;
  state.pendingRedemptions = [{ id: 'opaque', title: 'One', store, code: 'TEST', url: '', addedAt: 1 }];
  vi.spyOn(browser.permissions, 'contains').mockImplementation((async () => true) as any);
  const job = { ...redeemJob('opaque', 'One'), automatic: true };
  await browser.storage.local.set(state);
  expect(await queueTarget(job)).toHaveProperty('url');
  for (const change of [{ autoClaim: false }, { listOnly: true }, { storeAutoClaim: { [source]: false } }]) {
    await browser.storage.local.set({ settings: { ...state.settings, ...change } });
    expect(await queueTarget(job)).toHaveProperty('blocked');
  }
  await browser.storage.local.set({ settings: state.settings, enabled: { [source]: false } });
  expect(await queueTarget(job)).toHaveProperty('blocked');
  expect(await queueTarget({ ...job, automatic: false })).toHaveProperty('url');
});

it('Q-22: accepts matching queueProbe URL even when fragment differs', async () => {
  vi.spyOn(browser.tabs, 'query').mockResolvedValue([{ id: 9, url: a.url + '#section' }] as any);
  vi.spyOn(browser.tabs, 'sendMessage').mockResolvedValue({ attempt: 'attempt', url: a.url + '#other' } as any);
  expect(await inspectTask(a)).toBe('owned');
  vi.mocked(browser.tabs.sendMessage).mockResolvedValue({ attempt: 'attempt', url: a.url + '?changed=1' } as any);
  expect(await inspectTask(a)).toBe('unknown');
});

it('Q-08: blocks manual jobs whose listing URL changed or hit newly enabled skip rules', async () => {
  const { createDefaults } = await import('@/core/storage');
  const base = createDefaults();
  const game = { platform: 'steam' as const, key: '1', title: 'Test', url: 'https://store.steampowered.com/app/1/' };
  await browser.storage.local.set({ ...base, games: { steam: { current: [{ ...game, url: 'https://store.steampowered.com/app/1/new' }], upcoming: [], fetchedAt: 1 } } });
  expect(await queueTarget(claimJob(game))).toHaveProperty('blocked');
  await browser.storage.local.set({
    ...base,
    settings: { ...base.settings, skipMature: true },
    games: { steam: { current: [{ ...game, traits: { mature: true } }], upcoming: [], fetchedAt: 1 } },
  });
  expect(await queueTarget(claimJob(game))).toHaveProperty('blocked');
});

it('Q-06: blocks redemption jobs when the mapped store is known signed out', async () => {
  const { createDefaults } = await import('@/core/storage');
  const base = createDefaults();
  vi.spyOn(browser.permissions, 'contains').mockImplementation((async () => true) as any);
  await browser.storage.local.set({
    ...base,
    loginState: { gog: false },
    pendingRedemptions: [{ id: 'opaque', title: 'Code', store: 'gog', code: 'SECRET', url: '', addedAt: 1 }],
  });
  expect(await queueTarget(redeemJob('opaque', 'Code'))).toHaveProperty('blocked');
});

it('Q-05/Q-16: queueFetch honors 503 Retry-After, throws StoreRefusedError on cooldown, and preserves 429 on fault', async () => {
  const { coordinator, queueFetch } = await import('@/core/queueBrowser');
  const { StoreRefusedError } = await import('@/core/errors');
  const record = { ...emptyQueue(), retryAt: Date.now() + 60000, failures: 1 };
  const snap = vi.spyOn(coordinator, 'snapshot').mockReturnValue(record);
  await expect(queueFetch('https://store.test')).rejects.toBeInstanceOf(StoreRefusedError);
  snap.mockReturnValue(emptyQueue());
  const rl = vi.spyOn(coordinator, 'rateLimit').mockRejectedValueOnce(new Error('faulted'));
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '10' } }));
  const res429 = await queueFetch('https://store.test');
  expect(res429.status).toBe(429);
  expect(rl).toHaveBeenCalledWith('10');
  rl.mockResolvedValueOnce();
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('', { status: 503, headers: { 'Retry-After': '30' } }));
  const res503 = await queueFetch('https://store.test');
  expect(res503.status).toBe(503);
  expect(rl).toHaveBeenCalledWith('30');
});

it('SEC-11.1: strips legacy extra.externalClaimLink when loading durableQueue', async () => {
  vi.resetModules();
  const game = { platform: 'primegaming', key: 'k1', title: 'Prime', url: 'https://luna.amazon.com/claims/home', extra: { externalClaimLink: 'https://secret.example/?key=1' } };
  await browser.storage.local.set({
    durableQueue: {
      ...emptyQueue(),
      waiting: [{ id: 'claim:primegaming:k1', kind: 'claim', platform: 'primegaming', title: 'Prime', game }],
      history: [{ job: { id: 'claim:primegaming:k1', kind: 'claim', platform: 'primegaming', title: 'Prime', game }, result: 'claimed', at: 1 }],
    },
  });
  const mod = await import('@/core/queueBrowser');
  await mod.coordinator.initialize();
  expect(JSON.stringify(mod.coordinator.snapshot())).not.toContain('externalClaimLink');
});

it('refuses a stale Prime job if refreshed eligibility or redemption destination changes on the same URL', async () => {
  const { createDefaults } = await import('@/core/storage');
  const game = { platform: 'primegaming' as const, key: '1', title: 'Test', url: 'https://luna.amazon.com/claims/1',
    extra: { canClaim: true, unknownEligibility: false, claimedInLuna: false, externalStore: 'gog' } };
  for (const change of [{ canClaim: false }, { externalStore: 'epic' }]) {
    const current = [{ ...game, extra: { ...game.extra, ...change } }];
    await browser.storage.local.set({ ...createDefaults(), games: { primegaming: { current, upcoming: [], fetchedAt: 1 } } });
    expect(await queueTarget(claimJob(game), true)).toMatchObject({ blocked: expect.stringContaining('no longer eligible') });
  }
});
