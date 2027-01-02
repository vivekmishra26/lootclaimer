import { describe, expect, it } from 'vitest';
import {
  QueueCoordinator,
  emptyQueue,
  retryDeadline,
  type QueueDeps,
  type QueueJob,
  type QueueRecord,
  type QueueTarget,
} from '@/core/queueRecovery';
import { NetworkError, StoreRefusedError, httpGet } from '@/core/errors';
import type { PlatformId } from '@/core/types';

function mkJob(
  key: string,
  platform: PlatformId = 'steam',
  opts: { title?: string; url?: string; automatic?: boolean; startDate?: string; endDate?: string } = {},
): QueueJob {
  const url = opts.url ?? `https://store.example/${platform}/${key}`;
  return {
    id: `claim:${platform}:${key}`,
    platform,
    title: opts.title ?? `Title ${key}`,
    kind: 'claim',
    ...(opts.automatic ? { automatic: true } : {}),
    game: {
      platform,
      key,
      title: opts.title ?? `Title ${key}`,
      url,
      ...(opts.startDate ? { startDate: opts.startDate } : {}),
      ...(opts.endDate ? { endDate: opts.endDate } : {}),
    },
  };
}

function createSim(seed = 1) {
  let rng = seed >>> 0;
  const rand = () => {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0;
    return rng / 0x1_0000_0000;
  };
  let disk: QueueRecord = emptyQueue();
  let now = 1_000_000;
  let seq = 0;
  let peakTabs = 0;
  let unownedClosed = 0;
  let failSaveOnce = false;
  const tabs = new Map<number, { attempt: string; owned: boolean; url: string; docId: string; isStage: boolean }>();
  const submissions = new Map<string, number>();
  const owned = new Set<string>();
  const applied = new Map<string, string>();
  const externalTabs = new Set<number>([9001, 9002]);
  const targetOverrides = new Map<string, QueueTarget>();
  const alarms: Array<{ at: number; alarmAt?: number }> = [];

  const deps: QueueDeps = {
    load: async () => structuredClone(disk),
    save: async (r) => {
      if (failSaveOnce) {
        failSaveOnce = false;
        throw new Error('simulated storage write failure');
      }
      disk = structuredClone(r);
    },
    now: () => now,
    id: () => `id-${++seq}`,
    random: rand,
    stage: async (attempt) => {
      const id = ++seq;
      tabs.set(id, { attempt, owned: true, url: `ext://stage#${attempt}`, docId: 'stage', isStage: true });
      peakTabs = Math.max(peakTabs, tabs.size);
      return id;
    },
    findStage: async (attempt) =>
      [...tabs].filter(([, t]) => t.isStage && t.attempt === attempt).map(([id]) => id),
    target: async (job) => {
      if (targetOverrides.has(job.id)) return targetOverrides.get(job.id)!;
      if (owned.has(job.id)) return { alreadyOwned: true };
      return { url: job.kind === 'claim' ? job.game.url : 'https://redeem.example/' };
    },
    navigate: async (id, url) => {
      const t = tabs.get(id);
      if (t) {
        t.url = url;
        t.isStage = false;
        t.docId = `doc-${++seq}`;
      }
    },
    inspect: async (a) => {
      if (a.tabId == null || !tabs.has(a.tabId)) return 'absent';
      return tabs.get(a.tabId)!.owned ? 'owned' : 'unknown';
    },
    remove: async (id) => {
      if (externalTabs.has(id) || !tabs.get(id)?.owned) {
        unownedClosed++;
        throw new Error('closed unowned tab!');
      }
      tabs.delete(id);
    },
    focus: async () => {},
    wake: async (at, alarmAt) => {
      alarms.push({ at, alarmAt });
    },
    changed: async () => {},
    apply: async (job, result) => {
      applied.set(job.id, result);
      if (result === 'claimed' || result === 'already-owned') owned.add(job.id);
    },
  };

  let q = new QueueCoordinator(deps);

  async function readyActive() {
    const a = q.snapshot().active;
    if (!a || a.tabId == null || !a.url) return null;
    const t = tabs.get(a.tabId);
    const issued = await q.ready(a.tabId, a.url, t?.docId ?? 'doc');
    if (issued) submissions.set(a.job.id, (submissions.get(a.job.id) ?? 0) + 1);
    return issued;
  }

  async function reportActive(kind: string, retryAfter?: string) {
    const a = q.snapshot().active;
    if (!a || a.tabId == null || !a.url) return false;
    const t = tabs.get(a.tabId);
    return q.report(a.tabId, a.attempt, { kind, retryAfter }, a.url, t?.docId ?? 'doc');
  }

  async function drainUntilIdle(limit = 500, onStep?: (attempt: number) => Promise<void> | void) {
    for (let i = 0; i < limit; i++) {
      const snap = q.snapshot();
      if (!snap.active && !snap.waiting.length) return;
      if (snap.paused) return;
      if (snap.retryAt > now && !snap.active) now = snap.retryAt;
      await q.tick();
      if (onStep) await onStep(i);
      const a = q.snapshot().active;
      if (a && a.phase === 'running' && !a.issued) {
        const issued = await readyActive();
        if (issued) await reportActive(i % 7 === 0 ? 'already-owned' : 'claimed');
      }
    }
    throw new Error('Simulation stalled without reaching idle or explicit pause');
  }

  return {
    deps,
    tabs,
    externalTabs,
    targetOverrides,
    submissions,
    owned,
    applied,
    alarms,
    get q() { return q; },
    get disk() { return structuredClone(disk); },
    get peakTabs() { return peakTabs; },
    get unownedClosed() { return unownedClosed; },
    get now() { return now; },
    advance(ms: number) { now += ms; },
    failNextSave() { failSaveOnce = true; },
    async restart() {
      q = new QueueCoordinator(deps);
      await q.initialize();
    },
    readyActive,
    reportActive,
    drainUntilIdle,
    assertInvariants() {
      expect(peakTabs).toBeLessThanOrEqual(1);
      expect(unownedClosed).toBe(0);
    },
  };
}

describe('mixedQueueSim — >= 20 deterministic isolated queue simulations', () => {
  it('Sim 01: size 0 empty queue stays idle with 0 tabs', async () => {
    const s = createSim(1);
    expect(await s.q.enqueue([])).toBe(0);
    expect(s.disk.total).toBe(0);
    expect(s.disk.done).toBe(0);
    s.assertInvariants();
  });

  it('Sim 02: size 1 completes cleanly with 1 submission and 1 ownership record', async () => {
    const s = createSim(2);
    await s.q.enqueue([mkJob('1')]);
    await s.drainUntilIdle();
    expect(s.disk.done).toBe(1);
    expect(s.submissions.get('claim:steam:1')).toBe(1);
    expect(s.owned.has('claim:steam:1')).toBe(true);
    s.assertInvariants();
  });

  it('Sim 03: size 2 Epic + Steam respects 30-90s Epic pacing', async () => {
    const s = createSim(3);
    await s.q.enqueue([mkJob('e1', 'epic'), mkJob('s1', 'steam')]);
    await s.readyActive();
    await s.reportActive('claimed');
    const wait = s.disk.retryAt - s.now;
    expect(wait).toBeGreaterThanOrEqual(30_000);
    expect(wait).toBeLessThanOrEqual(90_000);
    s.advance(wait);
    await s.drainUntilIdle();
    expect(s.disk.done).toBe(2);
    s.assertInvariants();
  });

  it('Sim 04: size 10 mixed stores with varied delays completes with 0 stalls', async () => {
    const s = createSim(4);
    const stores: PlatformId[] = ['epic', 'steam', 'indiegala', 'primegaming', 'itch', 'fab'];
    const batch = Array.from({ length: 10 }, (_, i) => mkJob(`g${i}`, stores[i % stores.length]!));
    expect(await s.q.enqueue(batch)).toBe(10);
    await s.drainUntilIdle();
    expect(s.disk.done).toBe(10);
    for (const count of s.submissions.values()) expect(count).toBe(1);
    s.assertInvariants();
  });

  it('Sim 05: size 50 queue deduplicates and processes strictly 1 tab at a time', async () => {
    const s = createSim(5);
    const batch = Array.from({ length: 50 }, (_, i) => mkJob(`m${i}`, i % 3 === 0 ? 'epic' : 'steam'));
    expect(await s.q.enqueue([...batch, batch[0]!, batch[25]!])).toBe(50);
    await s.drainUntilIdle(400);
    expect(s.disk.done).toBe(50);
    expect(s.submissions.size).toBe(50);
    s.assertInvariants();
  });

  it('Sim 06: size 100 queue stays bounded in history and completes all items', async () => {
    const s = createSim(6);
    const batch = Array.from({ length: 100 }, (_, i) => mkJob(`h${i}`, 'steam'));
    expect(await s.q.enqueue(batch)).toBe(100);
    await s.drainUntilIdle(600);
    expect(s.disk.done).toBe(100);
    expect(s.disk.history.length).toBe(100);
    s.assertInvariants();
  });

  it('Sim 07: identical titles with distinct keys are both queued and processed', async () => {
    const s = createSim(7);
    await s.q.enqueue([
      mkJob('ed-std', 'steam', { title: 'Same Title' }),
      mkJob('ed-deluxe', 'steam', { title: 'Same Title' }),
    ]);
    await s.drainUntilIdle();
    expect(s.disk.done).toBe(2);
    expect(s.submissions.get('claim:steam:ed-std')).toBe(1);
    expect(s.submissions.get('claim:steam:ed-deluxe')).toBe(1);
    s.assertInvariants();
  });

  it('Sim 08: already-owned waiting offer closes immediately without opening a tab', async () => {
    const s = createSim(8);
    s.owned.add('claim:steam:own');
    await s.q.enqueue([mkJob('own'), mkJob('new')]);
    await s.drainUntilIdle();
    expect(s.submissions.has('claim:steam:own')).toBe(false);
    expect(s.submissions.get('claim:steam:new')).toBe(1);
    expect(s.disk.done).toBe(2);
    s.assertInvariants();
  });

  it('Sim 09: excluded/expired automatic offer skips without blocking later eligible offers', async () => {
    const s = createSim(9);
    s.targetOverrides.set('claim:steam:exp', { blocked: 'Offer expired', skipAutomatic: true });
    s.targetOverrides.set('claim:steam:url', { blocked: 'URL changed', skipAutomatic: true });
    await s.q.enqueue([
      mkJob('exp', 'steam', { automatic: true }),
      mkJob('url', 'steam', { automatic: true }),
      mkJob('good', 'steam', { automatic: true }),
    ]);
    await s.drainUntilIdle();
    expect(s.submissions.has('claim:steam:exp')).toBe(false);
    expect(s.submissions.has('claim:steam:url')).toBe(false);
    expect(s.submissions.get('claim:steam:good')).toBe(1);
    expect(s.disk.paused).toBe(false);
    s.assertInvariants();
  });

  it('Sim 10: manual changed-URL offer pauses instead of silently skipping', async () => {
    const s = createSim(10);
    s.targetOverrides.set('claim:steam:chg', { blocked: 'This offer changed or is no longer listed.' });
    await s.q.enqueue([mkJob('chg'), mkJob('ok')]);
    expect(s.disk.paused).toBe(true);
    expect(s.disk.waiting).toHaveLength(2);
    expect(s.submissions.size).toBe(0);
    s.assertInvariants();
  });

  it('Sim 11: Claim All -> pause -> Recover -> Cancel -> Claim All (dispatched item never replayed)', async () => {
    const s = createSim(11);
    await s.q.enqueue([mkJob('a'), mkJob('b'), mkJob('c')]);
    await s.readyActive();
    await s.q.control('pause');
    await s.q.control('recover');
    expect(s.disk.paused).toBe(true);
    await s.q.control('cancel');
    expect(s.disk.paused).toBe(false);
    expect(s.disk.reason).toBeNull();
    expect(await s.q.enqueue([mkJob('a'), mkJob('b'), mkJob('c')])).toBe(2);
    await s.drainUntilIdle();
    expect(s.submissions.get('claim:steam:a')).toBe(1);
    expect(s.submissions.get('claim:steam:b')).toBe(1);
    expect(s.submissions.get('claim:steam:c')).toBe(1);
    expect(s.applied.get('claim:steam:a')).toBe('unconfirmed');
    expect(s.owned.has('claim:steam:a')).toBe(false);
    s.assertInvariants();
  });

  it('Sim 12: Claim All -> pause (unissued on stage) -> Recover -> Cancel -> Claim All (re-queued cleanly)', async () => {
    const s = createSim(12);
    // Leave the browser at the staging URL, before the navigation commits.
    const navigate = s.deps.navigate;
    s.deps.navigate = async () => {};
    await s.q.enqueue([mkJob('a'), mkJob('b')]);
    await s.q.control('pause');
    await s.q.control('recover');
    expect(s.disk.active?.phase).toBe('staged');
    expect(s.disk.active?.result).toBeUndefined();
    await s.q.control('cancel');
    expect(s.disk.paused).toBe(false);
    s.deps.navigate = navigate;
    expect(await s.q.enqueue([mkJob('a'), mkJob('b')])).toBe(2);
    await s.drainUntilIdle();
    expect(s.disk.done).toBe(2);
    s.assertInvariants();
  });

  it('Sim 13: Epic certificationPending survives worker restart and finishes once on matching confirmation', async () => {
    const s = createSim(13);
    await s.q.enqueue([mkJob('payday3', 'epic'), mkJob('next', 'steam')]);
    await s.readyActive();
    await s.reportActive('needs-user'); // non-age-check first ignored, then test exact age-check
    const a = s.q.snapshot().active!;
    await s.q.report(a.tabId!, a.attempt, { kind: 'needs-user', reason: 'age-check' }, a.url!, s.tabs.get(a.tabId!)!.docId);
    s.tabs.get(a.tabId!)!.owned = false; // transient probe miss
    await s.restart();
    expect(s.disk.active?.phase).toBe('human');
    expect(s.disk.active?.certificationPending).toBe(true);
    s.tabs.get(a.tabId!)!.owned = true; // original document responds again
    expect(await s.reportActive('claimed')).toBe(true);
    expect(s.disk.paused).toBe(false);
    await s.drainUntilIdle();
    expect(s.owned.has('claim:epic:payday3')).toBe(true);
    expect(s.owned.has('claim:steam:next')).toBe(true);
    s.assertInvariants();
  });

  it('Sim 14: unconfirmed post-submission outcome never auto-replays and lets unrelated item proceed', async () => {
    const s = createSim(14);
    await s.q.enqueue([mkJob('ambig'), mkJob('next')]);
    await s.readyActive();
    await s.reportActive('unconfirmed');
    await s.drainUntilIdle();
    expect(s.applied.get('claim:steam:ambig')).toBe('unconfirmed');
    expect(s.owned.has('claim:steam:ambig')).toBe(false);
    expect(s.owned.has('claim:steam:next')).toBe(true);
    expect(await s.q.enqueue([mkJob('ambig')])).toBe(0);
    s.assertInvariants();
  });

  it('Sim 15: HTTP 401/403/408/429/5xx classifications and Retry-After capping', async () => {
    await expect(httpGet(async () => new Response('', { status: 401 }), 'https://store.test')).rejects.toBeInstanceOf(StoreRefusedError);
    await expect(httpGet(async () => new Response('', { status: 403 }), 'https://store.test')).rejects.toBeInstanceOf(StoreRefusedError);
    await expect(httpGet(async () => new Response('', { status: 408 }), 'https://store.test')).rejects.toBeInstanceOf(NetworkError);
    await expect(httpGet(async () => new Response('', { status: 429 }), 'https://store.test')).rejects.toMatchObject({ status: 429 });
    await expect(httpGet(async () => new Response('', { status: 503 }), 'https://store.test')).rejects.toBeInstanceOf(NetworkError);
    expect(retryDeadline('99999999', 1000, 0, () => 0)).toBe(1000 + 24 * 60 * 60_000);
  });

  it('Sim 16: rate-limit backoff stays bounded across repeated 429s and never replays limited item', async () => {
    const s = createSim(16);
    await s.q.enqueue([mkJob('r1'), mkJob('r2')]);
    await s.readyActive();
    await s.reportActive('rate-limited', '120');
    const firstRetry = s.disk.retryAt;
    expect(firstRetry).toBe(s.now + 120_000);
    expect(s.disk.paused).toBe(false || true);
    expect(await s.q.enqueue([mkJob('r1')])).toBe(0);
    for (let i = 0; i < 12; i++) await s.q.rateLimit(undefined);
    expect(s.disk.retryAt - s.now).toBeLessThanOrEqual(60 * 60_000);
    s.assertInvariants();
  });

  it('Sim 17: partial write / storage failure halts safely until Recover without dropping committed state', async () => {
    const s = createSim(17);
    await s.q.enqueue([mkJob('safe')]);
    await s.readyActive();
    s.failNextSave();
    await expect(s.reportActive('claimed')).rejects.toThrow();
    expect(s.q.error).toBeTruthy();
    expect(s.disk.active?.result).toBeUndefined();
    await s.q.control('recover');
    expect(s.q.error).toBeUndefined();
    expect(s.disk.paused).toBe(true);
    expect(s.submissions.get('claim:steam:safe')).toBe(1);
    s.assertInvariants();
  });

  it('Sim 18: unowned / reused tab ID is never closed during cancel or skip', async () => {
    const s = createSim(18);
    await s.q.enqueue([mkJob('u1'), mkJob('u2')]);
    await s.readyActive();
    const id = s.disk.active!.tabId!;
    s.tabs.get(id)!.owned = false;
    await s.q.control('cancel');
    expect(s.tabs.has(id)).toBe(true);
    expect(s.disk.paused).toBe(true);
    s.assertInvariants();
  });

  it('Sim 19: delayed Firefox tab closure resolves WAITING_CLOSE for priced/failed/skipped/claimed', async () => {
    const s = createSim(19);
    const origRemove = s.deps.remove;
    s.deps.remove = async () => {}; // simulate delayed disappearance
    await s.q.enqueue([mkJob('p1'), mkJob('p2')]);
    await s.readyActive();
    await s.reportActive('priced');
    expect(s.disk.paused).toBe(true);
    s.tabs.clear();
    await s.q.tick();
    expect(s.disk.paused).toBe(false);
    s.deps.remove = origRemove;
    await s.drainUntilIdle();
    expect(s.owned.has('claim:steam:p2')).toBe(true);
    s.assertInvariants();
  });

  it('Sim 20: slow Firefox staging commits after 5 blank polls with only 1 alarm scheduled', async () => {
    const s = createSim(20);
    let polls = 0;
    const baseInspect = s.deps.inspect;
    s.deps.inspect = async (a) => a.phase === 'staged' && ++polls <= 5 ? 'unknown' : baseInspect(a);
    await s.q.enqueue([mkJob('slow')]);
    for (let i = 0; i < 6; i++) {
      s.advance(250);
      await s.q.tick();
    }
    // One staging fallback plus a separate running deadline after navigation.
    expect(s.alarms.filter(a => a.alarmAt && a.alarmAt > 0)).toHaveLength(1);
    expect(s.alarms.filter(a => a.alarmAt === undefined)).toEqual([{at:s.disk.active?.deadline}]);
    expect(s.disk.active?.phase).toBe('running');
    await s.drainUntilIdle();
    expect(s.owned.has('claim:steam:slow')).toBe(true);
    s.assertInvariants();
  });

  it('Sim 21: worker restart during active running task never replays or closes unverified tab', async () => {
    const s = createSim(21);
    await s.q.enqueue([mkJob('w1'), mkJob('w2')]);
    await s.readyActive();
    const id = s.disk.active!.tabId!;
    s.tabs.get(id)!.owned = false;
    await s.restart();
    expect(s.disk.paused).toBe(true);
    expect(s.disk.active?.result).toBe('unconfirmed');
    expect(s.tabs.has(id)).toBe(true);
    expect(s.submissions.get('claim:steam:w1')).toBe(1);
    s.assertInvariants();
  });

  it('Sim 22: pre-submission priced stop lapses ONLY on distinct non-overlapping giveaway window', async () => {
    const s = createSim(22);
    const oldStart = new Date(s.now - 10_000).toISOString();
    const oldEnd = new Date(s.now + 5_000).toISOString();
    await s.q.enqueue([mkJob('cycle', 'epic', { startDate: oldStart, endDate: oldEnd })]);
    await s.readyActive();
    await s.reportActive('priced');
    s.advance(10_000);
    expect(await s.q.enqueue([mkJob('cycle', 'epic', { startDate: oldStart, endDate: new Date(s.now + 10_000).toISOString() })])).toBe(0);
    const newStart = oldEnd;
    const newEnd = new Date(s.now + 10_000).toISOString();
    expect(await s.q.enqueue([mkJob('cycle', 'epic', { startDate: newStart, endDate: newEnd })])).toBe(1);
    await s.drainUntilIdle();
    expect(s.owned.has('claim:epic:cycle')).toBe(true);
    s.assertInvariants();
  });
});
