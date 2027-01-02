import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { StoreAdapter } from '@/core/adapter';
import type { AccessGroupId, FreeGame, ListResult } from '@/core/types';
import { NetworkError, StoreChangedError, StoreRefusedError } from '@/core/errors';
import { filterClaimable, resetRunLock, runChecks, type RunnerDeps, type RunOptions } from '@/core/runner';
import { createDefaults, type HealthRecord, type StorageSchema } from '@/core/storage';

const NOW = Date.parse('2026-12-20T12:00:00Z');

function game(platform: FreeGame['platform'], key: string, extra: Partial<FreeGame> = {}): FreeGame {
  return { platform, key, title: `Title ${key}`, url: `https://example.com/${key}`, ...extra };
}

function fakeAdapter(
  id: StoreAdapter['id'],
  group: AccessGroupId | null,
  list: StoreAdapter['list'],
  extra: Partial<StoreAdapter> = {},
): StoreAdapter {
  return {
    id,
    displayName: id,
    accessGroup: group,
    contentMatches: [],
    loginUrl: `https://example.com/${id}/login`,
    claimMode: 'tab',
    parsers: {},
    list,
    ...extra,
  };
}

interface Harness {
  state: StorageSchema;
  deps: RunnerDeps;
  saved: Array<{ platform: string; result: ListResult }>;
  health: Array<{ platform: string; record: HealthRecord }>;
  queued: Array<{ platform: string; keys: string[] }>;
  fallbacks: string[];
  logs: string[];
  finished: Array<{ ok: number; failed: number; offline: boolean }>;
}

function harness(adapters: StoreAdapter[], overrides: Partial<RunnerDeps> = {}, statePatch: Partial<StorageSchema> = {}): Harness {
  const state: StorageSchema = { ...createDefaults(NOW), ...statePatch };
  const h: Harness = {
    state,
    saved: [],
    health: [],
    queued: [],
    fallbacks: [],
    logs: [],
    finished: [],
    deps: {
      adapters,
      getState: async () => h.state,
      grantedGroups: async () => new Set<AccessGroupId>(['epicStore', 'gog', 'indieGala', 'primeGaming', 'itch']),
      saveList: async (platform, result) => {
        h.saved.push({ platform, result });
        h.state.games[platform] = { current: result.current, upcoming: result.upcoming, fetchedAt: NOW };
      },
      recordLogin: async (platform, value) => {
        h.state.loginState[platform] = value;
      },
      recordHealth: async (platform, record) => {
        h.health.push({ platform, record });
        h.state.health[platform] = record;
      },
      onClaimable: (platform, games) => {
        h.queued.push({ platform, keys: games.map((g) => g.key) });
      },
      openFallbackTab: (adapter) => {
        h.fallbacks.push(adapter.id);
      },
      log: (_l, message) => {
        h.logs.push(message);
      },
      finishRun: (summary, opts) => {
        h.finished.push({ ok: summary.ok, failed: summary.failed, offline: opts.offline });
      },
      now: () => NOW,
      fetch: (async () => new Response('')) as typeof fetch,
      ...overrides,
    },
  };
  return h;
}

function okList(current: FreeGame[] = [], upcoming: FreeGame[] = []): StoreAdapter['list'] {
  return async () => ({ current, upcoming, loginState: true });
}

const opts: RunOptions = {};

beforeEach(() => resetRunLock());

describe('runChecks', () => {
  it('prevents two runs at once (run lock taken before any await)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = fakeAdapter('epic', 'epicStore', async () => {
      await gate;
      return { current: [], upcoming: [], loginState: null };
    });
    const h = harness([slow], {}, { enabled: { epic: true } });
    const first = runChecks(opts, h.deps);
    const second = await runChecks(opts, h.deps);
    expect(second.skippedBecauseRunning).toBe(true);
    release();
    await first;
    expect(h.finished).toHaveLength(1);
    resetRunLock();
  });

  it('one adapter failing does not stop another from succeeding', async () => {
    const failing = fakeAdapter('epic', 'epicStore', async () => {
      throw new StoreChangedError('markup moved');
    });
    const working = fakeAdapter('indiegala', 'indieGala', okList([game('indiegala', 'g1')]));
    const h = harness([failing, working], {}, { enabled: { epic: true, indiegala: true } });
    const result = await runChecks(opts, h.deps);
    expect(result.ok).toBe(1);
    expect(result.failed).toBe(1);
    expect(h.state.health.epic?.status).toBe('changed');
    expect(h.state.health.indiegala?.status).toBe('ok');
    expect(h.queued).toEqual([{ platform: 'indiegala', keys: ['g1'] }]);
  });

  it('opens a fallback tab for a changed store but not for a network error', async () => {
    const changed = fakeAdapter(
      'epic',
      'epicStore',
      async () => {
        throw new StoreRefusedError('403', 403);
      },
      { listFallbackUrl: 'https://store.epicgames.com/en-US/free-games' },
    );
    const offline = fakeAdapter(
      'gog',
      'gog',
      async () => {
        throw new NetworkError('offline');
      },
      { listFallbackUrl: 'https://www.gog.com/en/' },
    );
    const h = harness([changed, offline], {}, { enabled: { epic: true, gog: true } });
    await runChecks(opts, h.deps);
    expect(h.fallbacks).toEqual(['epic']);
    expect(h.state.health.epic?.status).toBe('refused');
    expect(h.state.health.gog?.status).toBe('network');
  });

  it('treats a store with revoked permission as off', async () => {
    const adapter = fakeAdapter('itch', 'itch', okList([game('itch', 'i1')]));
    const h = harness([adapter], { grantedGroups: async () => new Set<AccessGroupId>() }, { enabled: { itch: true } });
    const result = await runChecks(opts, h.deps);
    expect(result.ok).toBe(0);
    expect(h.saved).toEqual([]);
    expect(h.finished[0]?.ok).toBe(0);
  });

  it('runs a core store (null access group) without optional permission', async () => {
    const adapter = fakeAdapter('steam', null, okList([game('steam', 's1')]));
    const h = harness([adapter], { grantedGroups: async () => new Set<AccessGroupId>() }, { enabled: { steam: true } });
    const result = await runChecks(opts, h.deps);
    expect(result.ok).toBe(1);
  });

  it('does not queue claims in list-only mode', async () => {
    const adapter = fakeAdapter('steam', null, okList([game('steam', 's1')]));
    const h = harness([adapter], {}, { enabled: { steam: true }, settings: { ...createDefaults().settings, listOnly: true } });
    const result = await runChecks(opts, h.deps);
    expect(result.ok).toBe(1);
    expect(h.queued).toEqual([]);
    expect(h.saved).toHaveLength(1);
  });

  it('schedules an offline retry only when nothing was reachable', async () => {
    const offline = fakeAdapter('steam', null, async () => {
      throw new NetworkError('offline');
    });
    const h = harness([offline], {}, { enabled: { steam: true } });
    await runChecks(opts, h.deps);
    expect(h.finished[0]).toEqual({ ok: 0, failed: 1, offline: true });

    resetRunLock();
    const ok = fakeAdapter('steam', null, okList([]));
    const h2 = harness([offline, ok], {}, { enabled: { steam: true, epic: true } });
    await runChecks(opts, h2.deps);
    expect(h2.finished[0]?.offline).toBe(false);
  });

  it('passes new games to the notification hook', async () => {
    const onNewGames = vi.fn();
    const adapter = fakeAdapter('steam', null, okList([game('steam', 'new1')]));
    const h = harness([adapter], { onNewGames }, { enabled: { steam: true }, seenGames: ['steam:old'] });
    await runChecks(opts, h.deps);
    expect(onNewGames).toHaveBeenCalledWith([expect.objectContaining({ key: 'new1' })]);
  });
});

describe('filterClaimable', () => {
  const base = createDefaults(NOW);

  it('keeps a new game', () => {
    const g = game('steam', 'a');
    expect(filterClaimable('steam', base, [g], NOW).claimable).toEqual([g]);
  });

  it('skips claimed, attempted-today, and region-unavailable games', () => {
    const a = game('steam', 'a');
    const b = game('steam', 'b');
    const c = game('steam', 'c');
    const result = filterClaimable(
      'steam',
      {
        ...base,
        claimed: { steam: { a: NOW - 5000 } },
        attempts: { steam: { b: NOW - 1000 } },
        unavailable: { 'steam:c': NOW },
      },
      [a, b, c],
      NOW,
    );
    expect(result.claimable).toEqual([]);
    expect(result.skipped.map((s) => s.reason)).toEqual(['claimed', 'attempted', 'unavailable']);
  });

  it('skips mature games when the skip rule is on', () => {
    const g = game('steam', 'm', { traits: { mature: true } });
    const rules = { ...base.settings, skipMature: true };
    const result = filterClaimable('steam', { ...base, settings: rules }, [g], NOW);
    expect(result.claimable).toEqual([]);
    expect(result.skipped[0]?.reason).toBe('mature');
  });

  it('retries a short offer after 3 hours', () => {
    const g = game('steam', 'g', { endDate: new Date(NOW + 2 * 3600_000).toISOString() });
    const state = { ...base, attempts: { steam: { g: NOW - 3 * 3600_000 } } };
    expect(filterClaimable('steam', state, [g], NOW).claimable).toEqual([g]);
  });
});

it('scheduled listing respects per-store automatic claim switches and actual accepted counts', async () => {
  const h = harness([
    fakeAdapter('steam', null, okList([game('steam', '1')])),
    fakeAdapter('indiegala', 'indieGala', okList([game('indiegala', '2')])),
  ], {}, {
    enabled: { steam: true, indiegala: true },
    settings: { ...createDefaults().settings, autoClaim: true, storeAutoClaim: { steam: false, indiegala: true } },
  });
  const enqueue = vi.fn(async () => 0);
  h.deps.onClaimable = enqueue;
  const run = await runChecks({ automatic: true }, h.deps);
  expect(h.saved).toHaveLength(2);
  expect(enqueue).toHaveBeenCalledTimes(1);
  expect(enqueue.mock.calls[0]).toContain('indiegala');
  expect(run.claimed).toBe(0);
});

it('keeps signed-out stores out of the scheduled queue while listing their offers', async () => {
  const h = harness([
    fakeAdapter('steam', null, async () => ({current:[game('steam','1')],upcoming:[],loginState:false})),
    fakeAdapter('indiegala', 'indieGala', okList([game('indiegala','2')])),
  ], {}, {enabled:{steam:true,indiegala:true}, settings:{...createDefaults().settings,autoClaim:true}});
  await runChecks({automatic:true}, h.deps);
  expect(h.saved).toHaveLength(2);
  expect(h.queued).toEqual([{platform:'indiegala',keys:['2']}]);
  expect(h.state.health.steam?.status).toBe('auth');
});
