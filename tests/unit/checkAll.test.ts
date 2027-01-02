import { describe, it, expect, beforeEach } from 'vitest';
import { checkAll, cancelRun, isListStale, resetRunLock, type CheckAllDeps } from '@/core/runner';
import { createDefaults, type StorageSchema, type StoreCheckResult } from '@/core/storage';
import type { StoreAdapter } from '@/core/adapter';
import { NetworkError, StoreChangedError } from '@/core/errors';
import type { AccessGroupId, FreeGame, ListResult, PlatformId } from '@/core/types';

const NOW = Date.parse('2026-12-20T12:00:00Z');

function game(platform: PlatformId, key: string): FreeGame {
  return { platform, key, title: `Game ${key}`, url: `https://example.test/${platform}/${key}` };
}

interface Fake extends StoreAdapter {
  list: StoreAdapter['list'];
}

function adapter(
  id: PlatformId,
  list: () => Promise<ListResult>,
  opts: { accessGroup?: AccessGroupId | null; host?: string } = {},
): Fake {
  return {
    id,
    displayName: id === 'primegaming' ? 'Prime Gaming' : id[0]!.toUpperCase() + id.slice(1),
    accessGroup: opts.accessGroup === undefined ? null : opts.accessGroup,
    contentMatches: [`https://${opts.host ?? `${id}.test`}/*`],
    loginUrl: `https://${id}.test/login`,
    list,
    claimMode: 'tab',
    parsers: {},
  };
}

function listOf(current: FreeGame[], loginState: boolean | null = true, upcoming: FreeGame[] = []): ListResult {
  return { current, upcoming, loginState };
}

function setup(adapters: Fake[], over: Partial<StorageSchema> = {}) {
  let state: StorageSchema = {
    ...createDefaults(NOW),
    ...over,
    settings: { ...createDefaults(NOW).settings, ...(over.settings ?? {}) },
  };
  const claims: Array<{ platform: PlatformId; keys: string[] }> = [];
  const saved: string[] = [];
  const health: Record<string, string> = {};
  const logins: Record<string, boolean | null> = {};
  const deps: CheckAllDeps = {
    adapters,
    getState: async () => state,
    grantedGroups: async () => new Set<AccessGroupId>(['epicStore', 'gog', 'primeGaming', 'itch', 'indieGala']),
    saveList: async (platform, res) => {
      saved.push(platform);
      state = { ...state, games: { ...state.games, [platform]: { current: res.current, upcoming: res.upcoming, fetchedAt: NOW } } };
    },
    recordLogin: async (platform, value) => {
      logins[platform] = value;
    },
    recordHealth: async (platform, rec) => {
      health[platform] = rec.status;
    },
    onClaimable: async (platform, games) => {
      claims.push({ platform, keys: games.map((g) => g.key) });
    },
    log: () => undefined,
    finishCheck: () => undefined,
    now: () => NOW,
    fetch: (async () => new Response('')) as unknown as typeof fetch,
  };
  return { deps, claims, saved, health, logins, getState: () => state };
}

const allEnabled = { epic: true, steam: true, gog: true } as StorageSchema['enabled'];

beforeEach(() => resetRunLock());

describe('checkAll (real Check now)', () => {
  it('scans every store and reports ok(n free)', async () => {
    const { deps } = setup(
      [
        adapter('epic', async () => listOf([game('epic', 'a'), game('epic', 'b')])),
        adapter('steam', async () => listOf([game('steam', 's')])),
        adapter('gog', async () => listOf([])),
      ],
      { settings: { ...createDefaults(NOW).settings, autoClaim: false } },
    );
    const r = await checkAll(deps);
    expect(r.found).toBe(3);
    expect(r.results.epic).toMatchObject({ status: 'ok', free: 2 });
    expect(r.results.steam).toMatchObject({ status: 'ok', free: 1 });
    expect(r.results.gog).toMatchObject({ status: 'none', free: 0 });
    expect(r.message).toBe('Found 3 free games.');
    expect(r.claimed).toBe(0);
  });

  it('one store fails while the others succeed', async () => {
    const { deps, health } = setup(
      [
        adapter('epic', async () => listOf([game('epic', 'a')])),
        adapter('steam', async () => {
          throw new NetworkError('network down');
        }),
        adapter('gog', async () => listOf([game('gog', 'g')])),
      ],
      { settings: { ...createDefaults(NOW).settings, autoClaim: false } },
    );
    const r = await checkAll(deps);
    expect(r.results.steam?.status).toBe('network-error');
    expect(r.results.epic?.status).toBe('ok');
    expect(r.results.gog?.status).toBe('ok');
    expect(r.found).toBe(2);
    expect(health.steam).toBe('network');
  });

  it('a signed-out store is reported with sign-in needed; unknown login is never signed out', async () => {
    const { deps } = setup(
      [
        adapter('epic', async () => listOf([], false)),
        adapter('gog', async () => listOf([], null)),
        adapter('steam', async () => listOf([])),
      ],
      { settings: { ...createDefaults(NOW).settings, autoClaim: false } },
    );
    const r = await checkAll(deps);
    expect(r.results.epic?.status).toBe('signed-out');
    expect(r.results.gog?.status).toBe('none');
    expect(r.results.steam?.status).toBe('none');
    expect(r.needsSignIn).toEqual(['epic']);
    expect(r.message).toBe('No free games found in completed checks. 1 store needs attention.');
  });

  it('a store without host access shows access-needed and the scan continues', async () => {
    let called = false;
    const { deps } = setup(
      [
        adapter('itch', async () => { called = true; return listOf([game('itch', 'i')]); }, { accessGroup: 'microsoft' }),
        adapter('steam', async () => listOf([game('steam', 's')])),
      ],
      { settings: { ...createDefaults(NOW).settings, autoClaim: false } },
    );
    const r = await checkAll(deps);
    expect(called).toBe(false);
    expect(r.results.itch?.status).toBe('access-needed');
    expect(r.results.steam?.status).toBe('ok');
    expect(r.found).toBe(1);
  });

  it('auto-claim ON claims only for stores that are enabled and have Claim automatically ON', async () => {
    const { deps, claims } = setup(
      [
        adapter('epic', async () => listOf([game('epic', 'a')])),
        adapter('steam', async () => listOf([game('steam', 's')])),
        adapter('indiegala', async () => listOf([game('indiegala', 'g')])),
      ],
      {
        enabled: { ...allEnabled, indiegala: true },
        settings: {
          ...createDefaults(NOW).settings,
          autoClaim: true,
          listOnly: false,
          storeAutoClaim: { epic: true, steam: false, indiegala: true },
        },
      },
    );
    const r = await checkAll(deps);
    expect(claims).toEqual([
      { platform: 'epic', keys: ['a'] },
      { platform: 'indiegala', keys: ['g'] },
    ]);
    expect(r.claimed).toBe(2);
    expect(r.results.steam?.status).toBe('ok');
    expect(r.message).toContain('Found 3 free games. Queued 2 to claim.');
  });

  it('auto-claim OFF claims nothing; list-only ON claims nothing', async () => {
    const cases = [
      { autoClaim: false, listOnly: false },
      { autoClaim: true, listOnly: true },
    ];
    for (const c of cases) {
      resetRunLock();
      const { deps, claims } = setup([adapter('epic', async () => listOf([game('epic', 'a')]))], {
        enabled: allEnabled,
        settings: { ...createDefaults(NOW).settings, ...c, storeAutoClaim: { epic: true } },
      });
      const r = await checkAll(deps);
      expect(claims).toEqual([]);
      expect(r.claimed).toBe(0);
      expect(r.found).toBe(1);
    }
  });

  it('a store toggle OFF for a store that has games still scans it but does not claim', async () => {
    const { deps, claims } = setup([adapter('gog', async () => listOf([game('gog', 'g')]))], {
      enabled: { epic: true },
      settings: { ...createDefaults(NOW).settings, autoClaim: true, storeAutoClaim: { gog: true } },
    });
    const r = await checkAll(deps);
    expect(r.results.gog?.status).toBe('ok');
    expect(claims).toEqual([]);
  });

  it('no games anywhere gives the friendly empty result', async () => {
    const { deps } = setup([
      adapter('epic', async () => listOf([])),
      adapter('steam', async () => listOf([])),
    ]);
    const r = await checkAll(deps);
    expect(r.found).toBe(0);
    expect(r.message).toBe('No free games right now.');
  });

  it('Prime reports missing membership only on explicit evidence', async () => {
    const { deps } = setup([adapter('primegaming', async () => ({ ...listOf([], true), noPrimeMembership: true }), { accessGroup: 'primeGaming' })], {
      settings: { ...createDefaults(NOW).settings, autoClaim: false },
    });
    const r = await checkAll(deps);
    expect(r.results.primegaming?.status).toBe('prime-no-membership');
  });

  it('cooldown blocks a second manual scan within 30 seconds', async () => {
    let calls = 0;
    const { deps } = setup([adapter('steam', async () => { calls += 1; return listOf([]); })], {
      lastCheckAt: NOW - 5_000,
    });
    const r = await checkAll(deps);
    expect(r.cooldown).toBe(true);
    expect(calls).toBe(0);
    expect(r.message).toContain('Checked just now');
  });

  it('attaches to an in-progress run instead of starting a second one', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const { deps } = setup([
      adapter('epic', async () => {
        calls += 1;
        await gate;
        return listOf([game('epic', 'a')]);
      }),
    ]);
    const first = checkAll(deps);
    const second = await checkAll(deps);
    expect(second.attachedToRun).toBe(true);
    release();
    const done = await first;
    expect(done.attachedToRun).toBeUndefined();
    expect(calls).toBe(1);
  });

  it('cancel mid-run stops the scan', async () => {
    const { deps } = setup([
      adapter('epic', async () => {
        cancelRun();
        return listOf([game('epic', 'a')]);
      }),
      adapter('steam', async () => listOf([game('steam', 's')])),
    ], { concurrency: 1 } as Partial<StorageSchema>);
    (deps as CheckAllDeps & { concurrency?: number }).concurrency = 1;
    const r = await checkAll(deps);
    expect(r.cancelled).toBe(true);
    expect(r.message).toBe('Check cancelled.');
    expect(r.results.steam).toBeUndefined();
  });

  it('serializes stores on the same host and keeps total concurrency at 3', async () => {
    let totalActive = 0;
    let maxTotal = 0;
    const activeByHost: Record<string, number> = {};
    let maxSameHost = 0;
    const make = (id: PlatformId, host: string) =>
      adapter(
        id,
        async () => {
          totalActive += 1;
          maxTotal = Math.max(maxTotal, totalActive);
          activeByHost[host] = (activeByHost[host] ?? 0) + 1;
          maxSameHost = Math.max(maxSameHost, activeByHost[host]!);
          await new Promise((r) => setTimeout(r, 15));
          activeByHost[host]! -= 1;
          totalActive -= 1;
          return listOf([]);
        },
        { host },
      );
    const { deps } = setup([
      make('epic', 'same.test'),
      make('steam', 'same.test'),
      make('gog', 'gog.test'),
      make('itch', 'itch.test'),
      make('indiegala', 'indie.test'),
    ], { settings: { ...createDefaults(NOW).settings, autoClaim: false } });
    const r = await checkAll(deps);
    expect(Object.keys(r.results).length).toBe(5);
    expect(maxSameHost).toBe(1);
    expect(maxTotal).toBeLessThanOrEqual(3);
  });

  it('marks lists older than 24 hours as stale', () => {
    expect(isListStale(NOW - 25 * 3600 * 1000, NOW)).toBe(true);
    expect(isListStale(NOW - 23 * 3600 * 1000, NOW)).toBe(false);
    expect(isListStale(null, NOW)).toBe(true);
  });

  it('results carry the documented statuses', async () => {
    const { deps } = setup([
      adapter('steam', async () => listOf([game('steam', 's')])),
      adapter('gog', async () => { throw new StoreChangedError('parser broke'); }),
    ], { settings: { ...createDefaults(NOW).settings, autoClaim: false } });
    const r = await checkAll(deps);
    const statuses = Object.values(r.results).map((x: StoreCheckResult) => x.status);
    expect(statuses).toContain('ok');
    expect(statuses).toContain('store-changed');
  });
});

describe('check startup recovery', () => {
  it.each(['getState', 'grantedGroups'] as const)('releases the lock when %s fails', async method => {
    const { deps } = setup([]);
    const original = deps[method];
    deps[method] = async () => { throw new Error('temporary failure'); };
    await expect(checkAll(deps)).rejects.toThrow('temporary failure');
    Object.assign(deps, { [method]: original });
    expect((await checkAll(deps)).attachedToRun).not.toBe(true);
  });
});

it('does not announce no free games when stores could not be checked', async () => {
  const { deps } = setup([
    adapter('steam', async () => listOf([], false)),
    adapter('gog', async () => { throw new NetworkError('offline'); }),
  ]);
  const result = await checkAll(deps);
  expect(result.message).not.toContain('No free games right now.');
  expect(result.message).toContain('2 stores need attention.');
});

it('saves the scan summary even when OS notifications fail', async () => {
  const { deps } = setup([adapter('steam', async () => listOf([]))]);
  let saved = false;
  deps.notify = async () => { throw new Error('notifications declined'); };
  deps.finishCheck = () => { saved = true; };
  await checkAll(deps);
  expect(saved).toBe(true);
});

it('syncs the open Luna listing without a health error or an automatic claim', async () => {
  const offer = { ...game('primegaming', 'one'), extra: { unknownEligibility: true, canClaim: false } };
  const { deps, claims, health } = setup([
    adapter('primegaming', async () => ({ ...listOf([offer], null), manualOffers: true })),
  ], {
    loginState: { primegaming: true },
    enabled: { primegaming: true },
    settings: { ...createDefaults(NOW).settings, autoClaim: true, storeAutoClaim: { primegaming: true } },
  });
  const result = await checkAll(deps);
  expect(result.results.primegaming).toMatchObject({ status: 'ok', free: 1 });
  expect(health.primegaming).toBe('ok');
  expect(claims).toEqual([]);
});

it('does not infer a missing Prime subscription from an empty listing', async () => {
  const { deps } = setup([adapter('primegaming', async () => listOf([], true))]);
  expect((await checkAll(deps)).results.primegaming?.status).toBe('none');
});

it('S-14: does not clear primegaming login on StoreTabNeededError or NetworkError', async () => {
  const { StoreTabNeededError } = await import('@/core/errors');
  for (const err of [new StoreTabNeededError('open tab'), new NetworkError('offline')]) {
    resetRunLock();
    const { deps, logins } = setup([adapter('primegaming', async () => { throw err; }, { accessGroup: 'primeGaming' })]);
    await checkAll(deps);
    expect(logins.primegaming).toBeUndefined();
  }
});

it('S-12: treats prime-no-membership as healthy and propagates manualOffers on StoreCheckResult', async () => {
  const { deps } = setup([
    adapter('primegaming', async () => ({ ...listOf([], true), noPrimeMembership: true }), { accessGroup: 'primeGaming' }),
  ]);
  const r = await checkAll(deps);
  expect(r.message).toBe('No free games right now.');

  resetRunLock();
  const offer = { ...game('primegaming', 'm1'), extra: { unknownEligibility: true, canClaim: false } };
  const manual = setup([adapter('primegaming', async () => ({ ...listOf([offer], null), manualOffers: true }), { accessGroup: 'primeGaming' })]);
  expect((await checkAll(manual.deps)).results.primegaming?.manualOffers).toBe(true);
});

it('Q-17: rechecks fresh storeAutoClaim after adapter.list() resolves', async () => {
  let state = {
    ...createDefaults(NOW),
    enabled: { epic: true },
    settings: { ...createDefaults(NOW).settings, autoClaim: true, storeAutoClaim: { epic: true } },
  };
  const { deps, claims } = setup([
    adapter('epic', async () => {
      state = { ...state, settings: { ...state.settings, storeAutoClaim: { epic: false } } };
      return listOf([game('epic', 'a')]);
    }),
  ]);
  deps.getState = async () => state;
  await checkAll(deps);
  expect(claims).toEqual([]);
});
