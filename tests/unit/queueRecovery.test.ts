import { describe, expect, it } from 'vitest';
import { QueueCoordinator, emptyQueue, retryDeadline, type QueueDeps, type QueueJob, type QueueRecord, type ActiveJob } from '@/core/queueRecovery';

const job = (id: string, platform: 'steam' | 'epic' = 'steam'): QueueJob => ({ id, title: id, platform, kind: 'claim', game: { platform, key: id, title: id, url: 'https://store.test/game' } });
function harness() {
  let disk = emptyQueue(); let now = 0; let next = 0; let peak = 0; let failSave = false;
  const tabs = new Map<number, { attempt: string; owned: boolean }>();
  const applied: string[] = []; const wakes: number[] = []; const focused: number[] = [];
  const deps: QueueDeps = {
    load: async () => structuredClone(disk),
    save: async r => { if (failSave) throw new Error('disk'); disk = structuredClone(r); },
    now: () => now, id: () => `attempt-${++next}`, random: () => 0,
    stage: async attempt => { const id = ++next; tabs.set(id, { attempt, owned: true }); peak = Math.max(peak, tabs.size); return id; },
    findStage: async attempt => [...tabs].filter(([, t]) => t.attempt === attempt).map(([id]) => id),
    target: async () => ({ url: 'https://store.test/game' }),
    navigate: async () => {},
    inspect: async a => !tabs.has(a.tabId!) ? 'absent' : tabs.get(a.tabId!)!.owned ? 'owned' : 'unknown',
    remove: async id => { tabs.delete(id); },
    focus: async id => { focused.push(id); }, wake: async at => { wakes.push(at); }, changed: async () => {},
    apply: async (j, result) => { if (!applied.includes(j.id)) applied.push(j.id); },
  };
  let q = new QueueCoordinator(deps);
  return {
    deps, tabs, applied, wakes, focused, get q() { return q; }, get disk() { return structuredClone(disk); }, get peak() { return peak; },
    setDisk(r: QueueRecord) { disk = r; }, advance(ms: number) { now += ms; }, failSave(on: boolean) { failSave = on; },
    async restart() { q = new QueueCoordinator(deps); await q.initialize(); },
    async ready() { const a = q.snapshot().active!; return q.ready(a.tabId!, a.url!, 'doc'); },
    async report(kind: string, retryAfter?: string) { const a = q.snapshot().active!; return q.report(a.tabId!, a.attempt, { kind, retryAfter }, a.url!, 'doc'); },
  };
}

describe('durable coordinator', () => {
  it('skips an item newly confirmed as owned while waiting without opening a tab', async () => {
    const h = harness();
    h.deps.target = async () => ({ alreadyOwned: true });
    await h.q.enqueue([job('a')]);
    expect(h.peak).toBe(0);
    expect(h.disk.done).toBe(1);
    expect(h.disk.history[0]?.result).toBe('already-owned');
    expect(h.disk.active).toBeNull();
  });
  it('completes two jobs with one live tab and persisted pacing', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.ready();
    await h.report('claimed'); expect(h.tabs.size).toBe(0); expect(h.applied).toEqual(['a']);
    h.advance(1499); await h.q.tick(); expect(h.tabs.size).toBe(0);
    h.advance(1); await h.q.tick(); await h.ready(); await h.report('already-owned');
    expect(h.applied).toEqual(['a', 'b']); expect(h.peak).toBe(1); expect(h.disk.done).toBe(2);
  });
  it('times out unconfirmed and keeps the live-tab lock across restart', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.ready();
    h.advance(181500); await h.q.tick(); await h.restart();
    expect(h.disk.active?.result).toBe('unconfirmed'); expect(h.disk.paused).toBe(true); expect(h.peak).toBe(1);
    await h.q.control('resume'); expect(h.disk.paused).toBe(true);
  });
  it('holds and focuses human tasks once, then continues on the same tab', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.ready();
    await h.report('needs-user'); await h.report('signed-out'); expect(h.focused).toHaveLength(1);
    await h.restart(); expect(h.disk.active?.phase).toBe('human');
    await h.q.control('continue'); await h.ready(); await h.report('claimed'); expect(h.peak).toBe(1);
  });
  it('waits through rejected removal and confirms absence after retry', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.ready();
    h.deps.remove = async () => { throw new Error('busy'); };
    await h.report('claimed'); h.advance(200000); await h.q.tick();
    expect(h.tabs.size).toBe(1); expect(h.disk.active?.phase).toBe('closing'); expect(h.disk.paused).toBe(true);
    h.deps.remove = async id => { h.tabs.delete(id); };
    await h.q.control('close'); expect(h.tabs.size).toBe(0); expect(h.applied).toEqual(['a']);
    await h.q.control('resume'); h.advance(1500); await h.q.tick(); expect(h.peak).toBe(1);
  });
  it('does not accept a resolved remove promise as evidence of closure', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.ready(); h.deps.remove = async () => {};
    await h.report('claimed'); h.advance(2000); await h.q.tick(); expect(h.peak).toBe(1); expect(h.disk.active).not.toBeNull();
  });
  it('pauses on ambiguous enumeration, storage faults, and recovery', async () => {
    const h = harness(); h.failSave(true); await expect(h.q.enqueue([job('a')])).rejects.toThrow(); expect(h.tabs.size).toBe(0);
    h.failSave(false); await h.q.control('recover'); await h.q.enqueue([job('a')]); await h.ready();
    h.deps.inspect = async () => { throw new Error('API failure'); }; await expect(h.q.tick()).rejects.toThrow();
    await expect(h.q.enqueue([job('b')])).rejects.toThrow(); expect(h.peak).toBe(1);
  });
  it('does not close a reused or repurposed tab ID', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.ready();
    h.tabs.get(h.disk.active!.tabId!)!.owned = false;
    await h.restart(); await h.q.control('cancel'); expect(h.tabs.size).toBe(1); expect(h.peak).toBe(1); expect(h.disk.active).not.toBeNull();
  });
  it('requires review after manual closure and an explicit retry for uncertain work', async () => {
    const h = harness(); await h.q.enqueue([job('a')]); await h.ready(); h.tabs.clear(); await h.q.tick();
    expect(h.disk.history[0]?.result).toBe('unconfirmed'); expect(await h.q.enqueue([job('a')])).toBe(0);
    expect(await h.q.enqueue([job('a')], true)).toBe(1); expect(h.tabs.size).toBe(0);
    await h.q.control('resume'); h.advance(1500); await h.q.tick(); expect(h.tabs.size).toBe(1);
  });
  it('persists pause and cancel and does not replay successful work', async () => {
    const h = harness(); await h.q.control('pause'); await h.q.enqueue([job('a'), job('b')]); await h.restart(); expect(h.tabs.size).toBe(0);
    await h.q.control('resume'); await h.ready(); await h.report('claimed'); await h.q.control('cancel');
    await h.restart(); h.advance(200000); await h.q.tick(); expect(h.tabs.size).toBe(0); expect(h.disk.waiting).toEqual([]);
    expect(await h.q.enqueue([job('a')], true)).toBe(0);
  });
  it('deduplicates concurrent batches and redemption IDs without storing codes', async () => {
    const h = harness(); const redeem: QueueJob = { id: 'redeem:opaque-id', platform: 'primegaming', title: 'Code game', kind: 'redeem', redemptionId: 'opaque-id' };
    const counts = await Promise.all([h.q.enqueue([job('a'), redeem]), h.q.enqueue([job('a'), redeem])]);
    expect(counts).toEqual([2, 0]); expect(h.disk.total).toBe(2); expect(h.peak).toBe(1);
    await h.ready(); await h.report('claimed'); h.advance(1500); await h.q.tick(); expect(h.disk.active?.job.kind).toBe('redeem'); expect(h.peak).toBe(1);
  });
  it('ignores forged, stale, wrong-document and duplicate reports', async () => {
    const h = harness(); await h.q.enqueue([job('a')]); const a = await h.ready();
    expect(await h.q.report(a!.tabId!, 'wrong', { kind: 'claimed' }, a!.url!, 'doc')).toBe(false);
    expect(await h.q.report(a!.tabId!, a!.attempt, { kind: 'claimed' }, 'https://evil.test', 'doc')).toBe(false);
    expect(await h.q.report(a!.tabId!, a!.attempt, { kind: 'claimed' }, a!.url!, 'other-doc')).toBe(false);
    await h.report('claimed'); expect(await h.q.report(a!.tabId!, a!.attempt, { kind: 'claimed' }, a!.url!, 'doc')).toBe(false);
    expect(h.applied).toEqual(['a']);
  });
  it('reconciles a crash between tab creation and assignment persistence', async () => {
    const h = harness(); const stage = h.deps.stage;
    h.deps.stage = async attempt => { const id = await stage(attempt); h.failSave(true); return id; };
    await expect(h.q.enqueue([job('a'), job('b')])).rejects.toThrow(); expect(h.disk.active?.phase).toBe('creating');
    h.failSave(false); await h.restart(); expect(h.disk.active?.tabId).toBeDefined(); expect(h.peak).toBe(1);
  });
  it('pauses an interrupted dispatched but unacknowledged task', async () => {
    const h = harness(); await h.q.enqueue([job('a'), job('b')]); await h.restart();
    expect(h.disk.active?.phase).toBe('review'); expect(await h.ready()).toBeNull(); expect(h.peak).toBe(1);
  });
  it('preserves accepted outcomes across a crash while applying them', async () => {
    const h = harness(); await h.q.enqueue([job('a')]); await h.ready();
    h.deps.apply = async () => { throw new Error('disk'); }; await expect(h.report('claimed')).rejects.toThrow();
    expect(h.disk.active?.result).toBe('claimed'); h.deps.apply = async j => { h.applied.push(j.id); };
    h.tabs.clear(); await h.restart(); expect(h.applied).toEqual(['a']); expect(h.disk.history[0]?.result).toBe('claimed');
  });
  it('preserves Epic cooldown and rate-limit deadlines across restart without replay', async () => {
    const h = harness(); await h.q.enqueue([job('a', 'epic'), job('b')]); await h.ready(); await h.report('rate-limited', '7200');
    expect(h.disk.retryAt).toBe(7_200_000); await h.q.control('close'); await h.restart(); await h.q.control('resume');
    h.advance(7_199_999); await h.q.tick(); expect(h.tabs.size).toBe(0);
    h.advance(1); await h.q.tick(); expect(h.tabs.size).toBe(1); expect(h.disk.active?.job.id).toBe('b');
  });
  it('holds an intent interrupted before tab creation until explicit reconciliation', async () => {
    const h = harness(); h.deps.stage = async () => { throw new Error('create interrupted'); };
    await expect(h.q.enqueue([job('a'), job('b')])).rejects.toThrow();
    expect(h.disk.active?.phase).toBe('creating'); await h.restart();
    expect(h.disk.paused).toBe(true); expect(h.tabs.size).toBe(0);
    await h.q.control('recover'); expect(h.disk.active).toBeNull();
    expect(h.disk.history[0]?.result).toBe('unconfirmed'); expect(h.disk.waiting).toHaveLength(1);
  });
  it.each(['claimed', 'failed'])('preserves maximum Epic spacing after %s', async result => {
    const h = harness(); h.deps.random = () => 1;
    await h.q.enqueue([job('a', 'epic'), job('b')]); await h.ready(); await h.report(result);
    expect(h.disk.retryAt).toBe(90000); await h.restart();
    h.advance(89999); await h.q.tick(); expect(h.tabs.size).toBe(0);
    h.advance(1); await h.q.tick(); expect(h.peak).toBe(1);
  });
  it('persists a listing rate limit without replaying the listing', async () => {
    const h = harness(); await h.q.rateLimit('120'); await h.restart();
    await h.q.enqueue([job('a')]); expect(h.tabs.size).toBe(0);
    h.advance(120000); await h.q.tick(); expect(h.tabs.size).toBe(1);
  });
  it('honors waiting-for-access without opening or requesting a permission', async () => {
    const h = harness(); h.deps.target = async () => ({ blocked: 'Waiting for access' }); await h.q.enqueue([job('a')]);
    expect(h.disk.reason).toBe('Waiting for access'); expect(h.tabs.size).toBe(0); expect(h.disk.waiting).toHaveLength(1);
  });
});

describe('Retry-After', () => {
  it('honors seconds and HTTP dates even beyond fallback bounds', () => {
    const now = Date.parse('2026-12-25T00:00:00Z');
    expect(retryDeadline('7200', now, 0, () => 0)).toBe(now + 7200000);
    expect(retryDeadline('Fri, 25 Dec 2026 04:00:00 GMT', now, 0, () => 0)).toBe(now + 14400000);
  });
  it('uses bounded increasing jittered fallback for invalid or missing values', () => {
    expect(retryDeadline(undefined, 0, 0, () => 0)).toBe(24000);
    expect(retryDeadline('bad', 0, 1, () => 1)).toBe(60000);
    expect(retryDeadline('-1', 0, 20, () => 1)).toBe(3600000);
  });
});

it('rechecks automatic consent before a newly loaded tab receives a task', async()=>{
  const h=harness();
  await h.q.enqueue([{...job('auto'),automatic:true}]);
  const tab=h.disk.active!.tabId!;
  h.deps.target=async()=>({blocked:'Automatic claims disabled'});
  expect(await h.q.ready(tab,'https://store.test/game')).toBeNull();
  expect(h.disk.paused).toBe(true);
  expect(h.disk.active?.issued).toBe(false);
  expect(h.disk.reason).toContain('disabled');
});

it('restores only verification controls after a challenge reload and waits for Continue', async () => {
  const h = harness();
  const item = job('check');
  item.platform = 'itch';
  if (item.kind === 'claim') item.game.platform = 'itch';
  await h.q.enqueue([item]);
  const a = (await h.ready())!;
  await h.q.report(a.tabId!, a.attempt, {kind:'needs-user',reason:'security-check'}, a.url!, 'doc');
  await h.restart();
  expect(h.q.verificationLease(a.tabId!, a.url!)).toBe(a.attempt);
  expect(h.q.verificationLease(a.tabId!, a.url! + '/different')).toBeNull();
  expect(h.q.verificationLease(a.tabId! + 1, a.url!)).toBeNull();
  expect(await h.q.ready(a.tabId!, a.url!, 'next')).toBeNull();
  expect(h.disk.paused).toBe(true);
  await h.q.control('continue');
  expect(await h.q.ready(a.tabId!, a.url!, 'next')).toBeTruthy();
  expect(h.q.verificationLease(a.tabId!, a.url!)).toBeNull();
  expect(h.peak).toBe(1);
});

describe('skip an individual queue entry', () => {
  it('skips only the selected waiting game across a restart and keeps the active tab', async () => {
    const h = harness();
    await h.q.enqueue([job('a'),job('b'),job('c')]);
    const a = await h.ready();
    const selected = h.disk.waiting[0]!.queueId!;
    expect(await h.q.skip(selected)).toBe(true);
    expect(await h.q.skip(selected)).toBe(false);
    await h.restart();
    expect(h.disk.active?.attempt).toBe(a?.attempt);
    expect(h.disk.waiting.map(j => j.id)).toEqual(['c']);
    expect(h.disk.history[0]?.result).toBe('skipped');
    expect(h.disk).toMatchObject({total:3,done:1,skippedIds:['b']});
    expect(await h.q.enqueue([job('b')])).toBe(0);
    await h.report('claimed');
    h.advance(1500); await h.q.tick();
    expect(h.disk.active?.job.id).toBe('c');
    await h.ready(); await h.report('already-owned');
    expect(h.disk.done).toBe(3);
    expect(h.applied).toEqual(['a','c']);
    expect(await h.q.enqueue([job('b')])).toBe(1);
    expect(await h.q.skip(selected)).toBe(false);
    expect(h.disk.skippedIds).toEqual([]);
  });

  it('preserves an explicit pause, even when skipping the active game', async () => {
    const h = harness();
    await h.q.enqueue([job('a'),job('b')]);
    await h.ready();
    await h.q.control('pause');
    expect(await h.q.skip(h.disk.active!.attempt)).toBe(true);
    h.advance(5000); await h.q.tick();
    expect(h.tabs.size).toBe(0);
    expect(h.disk.paused).toBe(true);
    await h.q.control('resume');
    expect(h.disk.active?.job.id).toBe('b');
  });

  it('continues past a sign-in hold, rejects late reports, and never silently retries a dispatched attempt', async () => {
    const h = harness();
    await h.q.enqueue([job('a'),job('b')]);
    const a = (await h.ready())!;
    await h.report('signed-out');
    expect(await h.q.skip(a.attempt)).toBe(true);
    expect(h.disk.history[0]).toMatchObject({result:'unconfirmed',skipped:true});
    expect(await h.q.report(a.tabId!,a.attempt,{kind:'claimed'},a.url!,'doc')).toBe(false);
    expect(h.applied).toEqual([]);
    expect(h.disk.paused).toBe(false);
    expect(h.tabs.size).toBe(0);
    h.advance(1500); await h.q.tick();
    expect(h.disk.active?.job.id).toBe('b');
    expect(await h.q.skip(a.attempt)).toBe(false);
    await h.ready(); await h.report('claimed');
    expect(await h.q.enqueue([job('a')])).toBe(0);
    expect(await h.q.enqueue([job('a')],true)).toBe(1);
    expect(h.peak).toBe(1);
  });

  it('removes a blocked first item and continues without granting access', async () => {
    const h = harness();
    h.deps.target = async j => j.id === 'a' ? {blocked:'Waiting for access'} : {url:'https://store.test/game'};
    await h.q.enqueue([job('a'), job('b')]);
    expect(h.disk.paused).toBe(true);
    await h.q.skip(h.disk.waiting[0]!.queueId!);
    expect(h.disk.paused).toBe(false);
    expect(h.disk.active?.job.id).toBe('b');
  });

  it('skips the final waiting item during cooldown without changing the deadline', async () => {
    const h = harness();
    await h.q.rateLimit('60');
    await h.q.enqueue([job('a')]);
    expect(await h.q.skip(h.disk.waiting[0]!.queueId!)).toBe(true);
    expect(h.disk).toMatchObject({total:1,done:1,active:null,waiting:[],retryAt:60000});
    expect(h.tabs.size).toBe(0);
  });

  it('never closes an unverified tab or hands off an item skipped during navigation', async () => {
    const h = harness();
    await h.q.enqueue([job('a'), job('b')]);
    const a = h.disk.active!;
    h.tabs.get(a.tabId!)!.owned = false;
    expect(await h.q.skip(a.attempt)).toBe(true);
    expect(await h.ready()).toBeNull();
    expect(h.q.skippedLease(a.tabId!,'https://store.test/other')).toBeNull();
    expect(h.q.skippedLease(a.tabId!,a.url!)).toBe(a.attempt);
    h.advance(10001); await h.q.tick();
    expect(h.disk.paused).toBe(true);
    expect(h.tabs.size).toBe(1);
    expect(h.applied).toEqual([]);
    expect(h.peak).toBe(1);
  });

  it('does not treat redemption tasks as games', async () => {
    const h = harness();
    await h.q.enqueue([{kind:'redeem',id:'redeem:1',redemptionId:'1',title:'Key',platform:'steam'}]);
    expect(await h.q.skip(h.disk.active!.attempt)).toBe(false);
    expect(h.tabs.size).toBe(1);
  });
});

it('skips a task under rate-limit review without shortening the store deadline', async () => {
  const h = harness();
  await h.q.enqueue([job('first'), job('next')]);
  const first = (await h.ready())!;
  await h.report('rate-limited', '120');
  expect(await h.q.skip(first.attempt)).toBe(true);
  expect(h.disk.retryAt).toBe(120000);
  expect(h.disk.paused).toBe(false);
  expect(h.disk.history[0]?.result).toBe('unconfirmed');
  h.advance(119999); await h.q.tick();
  expect(h.tabs.size).toBe(0);
  h.advance(1); await h.q.tick();
  expect(h.disk.active?.job.id).toBe('next');
});

describe('offer review across promotions', () => {
  const offer = (start: number, end: number): QueueJob => {
    const j = job('same-key', 'epic');
    if (j.kind !== 'claim') throw new Error();
    j.game.startDate = new Date(start).toISOString();
    j.game.endDate = new Date(end).toISOString();
    return j;
  };

  it.each(['priced', 'unavailable-region', 'not-found'])('remembers %s until a separate giveaway starts', async kind => {
    const h = harness();
    await h.q.enqueue([offer(-100, 5000)]);
    await h.ready();
    await h.report(kind);
    await h.restart();
    expect(h.disk.history[0]?.result).toBe(kind);
    expect(await h.q.enqueue([offer(5000, 8000)])).toBe(0);
    h.advance(5100);
    expect(await h.q.enqueue([offer(-100, 8000)])).toBe(0);
    expect(await h.q.enqueue([offer(4999, 8000)])).toBe(0);
    expect(await h.q.enqueue([offer(5000, 8000)])).toBe(1);
  });

  it.each(['unconfirmed', 'claimed', 'failed', 'already-owned'])('keeps %s protected even on a later listing', async kind => {
    const h = harness();
    await h.q.enqueue([offer(-100, 5000)]);
    await h.ready();
    await h.report(kind);
    h.advance(5100);
    expect(await h.q.enqueue([offer(5000, 8000)])).toBe(0);
  });

  it('keeps the prior stop when a retry is skipped before dispatch', async () => {
    const h = harness();
    await h.q.enqueue([offer(-100, 5000)]);
    await h.ready();
    await h.report('priced');
    await h.q.enqueue([offer(-100, 5000)], true);
    await h.q.skip(h.disk.waiting[0]!.queueId!);
    expect(await h.q.enqueue([offer(-100, 5000)])).toBe(0);
  });
});

describe('slow Firefox staging tabs', () => {
  function slowStage() {
    const h = harness();
    const inspect = h.deps.inspect;
    const visits: number[] = [];
    let ready = false;
    h.deps.inspect = async a => !ready && a.phase === 'staged' ? 'unknown' : inspect(a);
    h.deps.navigate = async id => { visits.push(id); };
    return { h, visits, commit: () => { ready = true; } };
  }

  it('waits through blank tab observations and navigates just once after restart', async () => {
    const { h, visits, commit } = slowStage();
    await h.q.enqueue([job('first'), job('second')]);
    expect(h.disk.paused).toBe(false);
    expect(h.disk.active?.phase).toBe('staged');
    expect(h.wakes[0]).toBeLessThan(1000);
    expect(await h.ready()).toBeNull();
    h.advance(250);
    await h.restart();
    expect(visits).toEqual([]);
    commit();
    await Promise.all([h.q.tick(), h.q.tick()]);
    expect(visits).toEqual([h.disk.active?.tabId]);
    expect(h.disk.active?.phase).toBe('running');
    expect(h.disk.waiting).toHaveLength(1);
    expect(h.peak).toBe(1);
  });

  it('times out without touching an unrelated tab and recovers only the exact marker', async () => {
    const { h, visits, commit } = slowStage();
    await h.q.enqueue([job('a')]);
    h.advance(11000);
    await h.q.tick();
    expect(h.disk.paused).toBe(true);
    expect(h.tabs.size).toBe(1);
    commit();
    const locate = h.deps.findStage;
    h.deps.findStage = async () => [999];
    await h.q.control('recover');
    expect(visits).toEqual([]);
    h.deps.findStage = locate;
    await h.q.control('recover');
    expect(visits).toEqual([h.disk.active?.tabId]);
    expect(h.disk.paused).toBe(false);
  });

  it('recovers the staging pause from 1.5.4 without replaying a previous game', async () => {
    const { h, visits, commit } = slowStage();
    await h.q.enqueue([job('a'), job('b')]);
    const disk = h.disk;
    disk.active!.phase = 'review';
    disk.reason = 'Staging tab ownership is uncertain. Close it yourself, then Recover.';
    disk.paused = true;
    h.setDisk(disk);
    commit();
    await h.q.control('recover');
    expect(h.disk.active?.phase).toBe('running');
    expect(visits).toHaveLength(1);
    expect(h.disk.waiting[0]?.id).toBe('b');
  });
});

describe('Recover, cancel and claim again', () => {
  it('restarts after cancellation without replaying a dispatched game', async () => {
    const h = harness();
    await h.q.enqueue([job('a'), job('b'), job('c')]);
    await h.ready();
    await h.q.control('recover');
    await h.q.control('cancel');
    await h.restart();
    expect(h.disk.paused).toBe(false);
    expect(h.disk.reason).toBeNull();
    expect(await h.q.enqueue([job('a'), job('b'), job('c')])).toBe(2);
    h.advance(1600);
    await h.q.tick();
    expect(h.disk.active?.job.id).toBe('b');
    expect(h.disk.history[0]?.result).toBe('unconfirmed');
  });
  it('releases the old empty cancelled state but keeps a deliberate pause', async () => {
    const h = harness();
    h.setDisk({ ...emptyQueue(), paused: true, reason: 'Cancelled. Active acquisitions remain unconfirmed unless reported.' });
    await h.restart();
    expect(h.disk.paused).toBe(false);
    await h.q.control('pause');
    await h.restart();
    expect(h.disk.paused).toBe(true);
    await h.q.control('cancel');
    await h.q.enqueue([job('new')]);
    expect(h.disk.active?.job.id).toBe('new');
  });
  it('allows a never-dispatched game to be selected again after cancelling during preparation', async () => {
    const h = harness();
    const inspect = h.deps.inspect;
    h.deps.inspect = async a => a.phase === 'staged' ? 'unknown' : inspect(a);
    await h.q.enqueue([job('a'), job('b')]);
    await h.q.control('cancel');
    expect(h.disk.paused).toBe(false);
    expect(await h.q.enqueue([job('a'), job('b')])).toBe(2);
  });
  it('moves on to a different game after an unconfirmed report and confirmed tab closure', async () => {
    const h = harness();
    await h.q.enqueue([job('a'), job('b')]);
    await h.ready();
    await h.report('unconfirmed');
    h.advance(1600);
    await h.q.tick();
    expect(h.disk.active?.job.id).toBe('b');
    expect(h.disk.history[0]?.result).toBe('unconfirmed');
    expect(await h.q.enqueue([job('a')])).toBe(0);
  });
});
it('repairs a running intent only if the exact stage still exists and nothing was issued', async () => {
  const h = harness();
  await h.q.enqueue([job('a'), job('b')]);
  const before = h.disk.active!;
  await h.q.control('recover');
  expect(h.disk.active).toMatchObject({attempt:before.attempt, phase:'running', issued:false});
  expect(h.disk.paused).toBe(false);
  expect(h.peak).toBe(1);
});

it('releases a legacy cancelled itch queue only after the original tab is gone', async () => {
  const h = harness();
  await h.q.enqueue([job('a'), job('b')]);
  await h.ready();
  const saved = h.disk;
  saved.total = 40;
  saved.done = 1;
  saved.waiting = [];
  saved.paused = true;
  saved.reason = 'Cannot prove this tab still belongs to the queue. Close it yourself, then Recover.';
  const a = saved.active!;
  a.phase = 'closing';
  a.applied = true;
  a.result = 'unconfirmed';
  h.tabs.get(a.tabId!)!.owned = false;
  h.setDisk(saved);
  await h.restart();
  expect(h.disk.paused).toBe(true);
  expect(h.tabs.size).toBe(1);
  h.tabs.clear();
  await h.q.tick();
  expect(h.disk.active).toBeNull();
  expect(h.disk.paused).toBe(false);
  expect(h.disk.history[0]?.result).toBe('unconfirmed');
  expect(await h.q.enqueue([job('a'), job('b')])).toBe(1);
  h.advance(2000); await h.q.tick();
  expect(h.disk.active?.job.id).toBe('b');
});

it('does not focus a stale task or reissue a claim when showing a paused tab', async () => {
  const h = harness();
  h.deps.showTask = async id => { h.focused.push(id); return true; };
  await h.q.enqueue([job('a')]);
  const a = (await h.ready())!;
  expect(await h.q.showTask(a.attempt)).toBe(false);
  await h.q.control('pause');
  expect(await h.q.showTask('old')).toBe(false);
  expect(await h.q.showTask(a.attempt)).toBe(true);
  expect(h.focused).toEqual([a.tabId]);
  expect(await h.ready()).toBeNull();
  expect(h.disk.paused).toBe(true);
});

it('continues after Firefox confirms a delayed tab removal for a completed claim', async () => {
  const h = harness();
  await h.q.enqueue([job('a'),job('b')]);
  await h.ready();
  h.deps.remove = async () => {};
  await h.report('claimed');
  expect(h.disk.paused).toBe(true);
  h.tabs.clear();
  await h.q.tick();
  h.advance(1500);
  await h.q.tick();
  expect(h.disk.active?.job.id).toBe('b');
  expect(h.applied).toEqual(['a']);
});

it('skips only untouched ineligible automatic offers, without pausing later games', async () => {
  const h = harness();
  h.deps.target = async j => j.id === 'a'
    ? {blocked:'Offer expired',skipAutomatic:true} : {url:'https://store.test/game'};
  await h.q.enqueue([{...job('a'),automatic:true},job('b')]);
  expect(h.disk.history[0]).toMatchObject({result:'skipped',detail:'Offer expired'});
  expect(h.tabs.size).toBe(0);
  h.advance(250);
  await h.q.tick();
  expect(h.disk.active?.job.id).toBe('b');
  expect(h.disk.paused).toBe(false);
  const manual = harness();
  manual.deps.target = h.deps.target;
  await manual.q.enqueue([job('a')]);
  expect(manual.disk.paused).toBe(true);
  expect(manual.disk.waiting).toHaveLength(1);
});

it('releases only the Epic certification hold after a matching ownership report', async () => {
  const h = harness();
  await h.q.enqueue([job('one','epic'),job('two')]);
  await h.ready();
  const a = h.disk.active!;
  await h.q.report(a.tabId!,a.attempt,{kind:'needs-user',reason:'age-check'},a.url!,'doc');
  expect(h.disk.active?.certificationPending).toBe(true);
  expect(h.disk.paused).toBe(true);
  expect(await h.q.report(a.tabId!,a.attempt,{kind:'claimed'},a.url!,'other')).toBe(false);
  expect(h.disk.paused).toBe(true);
  await h.report('already-owned');
  expect(h.disk.paused).toBe(false);
  expect(h.disk.reason).toBeNull();
  expect(h.applied).toEqual(['one']);
  h.advance(91000);
  await h.q.tick();
  expect(h.disk.active?.job.id).toBe('two');
});

describe('Wave 2 queue recovery regressions', () => {
  it('Q-01/ES-05: preserves paused Epic certificationPending across restart and accepts late report', async () => {
    const h = harness();
    await h.q.enqueue([job('one', 'epic'), job('two')]);
    const a = (await h.ready())!;
    await h.q.report(a.tabId!, a.attempt, { kind: 'needs-user', reason: 'age-check' }, a.url!, 'doc');
    h.tabs.get(a.tabId!)!.owned = false; // transient probe failure
    await h.restart();
    expect(h.disk.active?.phase).toBe('human');
    expect(h.disk.active?.result).toBeUndefined();
    expect(h.disk.active?.certificationPending).toBe(true);
    expect(await h.q.report(a.tabId!, a.attempt, { kind: 'claimed' }, a.url!, 'doc')).toBe(true);
    expect(h.applied).toEqual(['one']);
  });

  it('Q-01: keeps paused unissued running task in staged on Recover when stage tab is intact', async () => {
    const h = harness();
    await h.q.enqueue([job('a'), job('b')]);
    await h.q.control('pause');
    await h.q.control('recover');
    expect(h.disk.active?.phase).toBe('staged');
    expect(h.disk.active?.result).toBeUndefined();
    expect(h.disk.paused).toBe(true);
  });

  it('Q-03: restoreHumanHold restores human hold when queueContinue fails', async () => {
    const h = harness();
    await h.q.enqueue([job('a')]);
    await h.ready();
    await h.report('needs-user');
    const before = h.q.snapshot().active!;
    await h.q.control('continue');
    await h.q.restoreHumanHold(before, 'The store page did not respond.');
    expect(h.disk.active?.phase).toBe('human');
    expect(h.disk.active?.issued).toBe(true);
    expect(h.disk.paused).toBe(true);
    expect(h.disk.reason).toContain('did not respond');
  });

  it.each(['priced', 'failed', 'unconfirmed', 'skipped'] as const)('Q-04: clears WAITING_CLOSE for claim outcome %s when tab absence is confirmed', async kind => {
    const h = harness();
    await h.q.enqueue([job('a'), job('b')]);
    const a = (await h.ready())!;
    h.deps.remove = async () => {};
    if (kind === 'skipped') await h.q.skip(a.attempt);
    else await h.report(kind);
    expect(h.disk.paused).toBe(true);
    h.tabs.clear();
    await h.q.tick();
    expect(h.disk.active).toBeNull();
    expect(h.disk.paused).toBe(false);
  });

  it('Q-04: does NOT clear WAITING_CLOSE for unconfirmed redemption', async () => {
    const h = harness();
    await h.q.enqueue([{ kind: 'redeem', id: 'redeem:1', redemptionId: '1', title: 'Key', platform: 'gog' }, job('b')]);
    await h.ready();
    h.deps.remove = async () => {};
    await h.report('unconfirmed');
    h.tabs.clear();
    await h.q.tick();
    expect(h.disk.paused).toBe(true);
  });

  it('Q-05/SEC-02: caps Retry-After at 24h, preserves failures on valid headers, and resets failures after success', async () => {
    const now = Date.parse('2026-12-25T00:00:00Z');
    expect(retryDeadline('999999999', now, 0, () => 0)).toBe(now + 24 * 60 * 60_000);
    expect(retryDeadline('Sat, 25 Dec 2099 00:00:00 GMT', now, 0, () => 0)).toBe(now + 24 * 60 * 60_000);
    const h = harness();
    await h.q.rateLimit('0');
    expect(h.disk.failures).toBe(0);
    await h.q.rateLimit(undefined);
    expect(h.disk.failures).toBe(1);
    h.advance(60_000);
    await h.q.enqueue([job('ok')]);
    await h.ready();
    await h.report('claimed');
    expect(h.disk.failures).toBe(0);
  });

  it('Q-07: handles cancel during creating and multiple matching tabs on Recover', async () => {
    const h = harness();
    h.deps.stage = async () => { throw new Error('boom'); };
    await expect(h.q.enqueue([job('a')])).rejects.toThrow();
    h.deps.findStage = async () => [10, 11];
    await h.q.control('recover');
    expect(h.disk.paused).toBe(true);
    expect(h.disk.reason).toContain('Multiple staging tabs');
    h.deps.findStage = async () => [];
    await h.q.control('cancel');
    expect(h.disk.active).toBeNull();
    expect(h.disk.paused).toBe(false);
  });

  it('Q-09: compacts history entries and caps resolved items while keeping active reviews', async () => {
    const h = harness();
    const stopGame = job('stop');
    if (stopGame.kind === 'claim') stopGame.game.description = 'x'.repeat(2000);
    await h.q.enqueue([stopGame]);
    await h.ready();
    await h.report('priced');
    expect((h.disk.history[0]!.job as any).game.description).toBeUndefined();
    for (let i = 0; i < 210; i++) {
      const item = job(`g${i}`);
      if (item.kind === 'claim') {
        item.game.description = 'big';
        item.game.imageUrl = 'https://cdn.test/img.png';
      }
      h.advance(1500);
      await h.q.enqueue([item]);
      await h.ready();
      await h.report('claimed');
    }
    expect(h.disk.history.length).toBe(201);
    expect(h.disk.history.some(e => e.job.id === 'stop' && e.result === 'priced')).toBe(true);
  });

  it('Q-11: accepts reload-once at most once and only for Epic', async () => {
    const h = harness();
    await h.q.enqueue([job('s1', 'steam')]);
    await h.ready();
    expect(await h.report('reload-once')).toBe(false);
    expect(h.disk.active?.issued).toBe(true);

    const e = harness();
    await e.q.enqueue([job('e1', 'epic')]);
    await e.ready();
    expect(await e.report('reload-once')).toBe(true);
    expect(e.disk.active?.reloaded).toBe(true);
    expect(e.disk.active?.issued).toBe(false);
    await e.ready();
    expect(await e.report('reload-once')).toBe(false);
    expect(e.disk.active?.issued).toBe(true);
  });

  it('Q-12: Recover during STAGE_TIMEOUT completes alreadyOwned task cleanly', async () => {
    const h = harness();
    const inspect = h.deps.inspect;
    h.deps.inspect = async a => a.phase === 'staged' ? 'unknown' : inspect(a);
    await h.q.enqueue([job('a')]);
    h.advance(11000);
    await h.q.tick();
    expect(h.disk.paused).toBe(true);
    h.deps.target = async () => ({ alreadyOwned: true });
    await h.q.control('recover');
    expect(h.disk.active).toBeNull();
    expect(h.disk.paused).toBe(false);
    expect(h.disk.history[0]?.result).toBe('already-owned');
  });

  it('Q-13: deduplicates skippedIds when a game is retried and skipped again in one run', async () => {
    const h = harness();
    h.deps.target = async j => j.id === 'a' ? { blocked: 'expired', skipAutomatic: true } : { url: 'https://store.test/game' };
    await h.q.enqueue([{ ...job('a'), automatic: true }, job('b')]);
    expect(h.disk.skippedIds).toEqual(['a']);
    await h.q.enqueue([job('a')], true);
    await h.q.skip(h.disk.waiting[0]!.queueId!);
    expect(h.disk.skippedIds).toEqual(['a']);
  });

  it('Q-18: schedules QUEUE_ALARM once during slow staging polling', async () => {
    const h = harness();
    const alarms: number[] = [];
    const inspect = h.deps.inspect;
    h.deps.inspect = async a => a.phase === 'staged' ? 'unknown' : inspect(a);
    h.deps.wake = async (at, alarmAt) => { if (alarmAt !== 0) alarms.push(alarmAt ?? at); };
    await h.q.enqueue([job('a')]);
    for (let i = 0; i < 10; i++) {
      h.advance(250);
      await h.q.tick();
    }
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).toBe(10_000);
  });

  it('Q-20: assigns missing queueId on active task during initialize', async () => {
    const h = harness();
    await h.q.enqueue([job('a')]);
    await h.ready();
    const saved = h.disk;
    delete saved.active!.job.queueId;
    h.setDisk(saved);
    await h.restart();
    expect(h.disk.active?.job.queueId).toBeTruthy();
  });

  it('ES-13: provides narrow read-only ageCheckLease for Steam /agecheck/app/<id>/ without changing sameTaskPage', async () => {
    const { sameTaskPage } = await import('@/core/queueRecovery');
    const steamUrl = 'https://store.steampowered.com/app/10/Title/';
    expect(sameTaskPage(steamUrl, 'https://store.steampowered.com/agecheck/app/10/')).toBe(false);
    const h = harness();
    h.deps.target = async () => ({ url: steamUrl });
    await h.q.enqueue([job('10', 'steam')]);
    const a = h.disk.active!;
    expect(h.q.ageCheckLease(a.tabId!, 'https://store.steampowered.com/agecheck/app/10/')).toBe(a.attempt);
    expect(h.q.ageCheckLease(a.tabId!, 'https://store.steampowered.com/agecheck/app/999/')).toBeNull();
    expect(h.q.ageCheckLease(a.tabId!, 'https://store.steampowered.com/sub/10/')).toBeNull();
    expect(await h.q.holdAgeCheck(a.tabId!, 'https://store.steampowered.com/agecheck/app/10/', a.attempt)).toBe(true);
    expect(h.disk.paused).toBe(true);
    expect(h.disk.active?.phase).toBe('human');
    expect(h.disk.active?.ageCheckPending).toBe(true);
    expect(h.disk.active?.issued).toBe(false);
    expect(h.q.verificationLease(a.tabId!, steamUrl)).toBe(a.attempt);
  });

  it('PG-08: normalizes GOG locale homepages in sameTaskPage while keeping redeem paths strict', async () => {
    const { sameTaskPage } = await import('@/core/queueRecovery');
    expect(sameTaskPage('https://www.gog.com/en/', 'https://www.gog.com/')).toBe(true);
    expect(sameTaskPage('https://www.gog.com/en-US', 'https://www.gog.com/fr/')).toBe(true);
    expect(sameTaskPage('https://www.gog.com/en/redeem', 'https://www.gog.com/redeem')).toBe(false);
  });

  it('ES-16: tolerates focus() failure when entering human hold', async () => {
    const h = harness();
    h.deps.focus = async () => { throw new Error('window closed'); };
    await h.q.enqueue([job('a')]);
    await h.ready();
    expect(await h.report('needs-user')).toBe(true);
    expect(h.q.error).toBeUndefined();
    expect(h.disk.active?.phase).toBe('human');
  });
});

it('rechecks manual Claim All at handoff and refuses an offer that changed while loading', async () => {
  const h = harness();
  await h.q.enqueue([job('a')]);
  h.deps.target = async () => ({ blocked: 'Offer expired' });
  expect(await h.ready()).toBeNull();
  expect(h.disk.active?.issued).toBe(false);
  expect(h.disk.reason).toBe('Offer expired');
});

it('rejects late handoff even when the deadline alarm has not fired yet', async () => {
  const h = harness();
  await h.q.enqueue([job('a')]);
  h.advance(180_000);
  expect(await h.ready()).toBeNull();
  expect(h.disk.active?.issued).toBe(false);
  expect(h.disk.paused).toBe(true);
});

it('restores the signed-out handoff without exposing a task or marking an unsent claim uncertain', async () => {
  const h = harness();
  await h.q.enqueue([job('a')]);
  h.deps.target = async () => ({ blocked: 'Signed out', signedOut: true });
  expect(await h.ready()).toBeNull();
  const a = h.disk.active!;
  expect(a.issued).toBe(false);
  await h.restart();
  expect(h.q.verificationLease(a.tabId!, a.url!)).toBe(a.attempt);
  expect(h.q.accepts(a.tabId!, a.url!, a.attempt)).toBe(false);
  await h.q.control('cancel');
  expect(h.disk.history[0]?.result).toBe('skipped');
  expect(h.disk.paused).toBe(false);
});
