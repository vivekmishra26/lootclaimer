import { describe, it, expect, vi } from 'vitest';
import { ClaimQueue, epicPauseMs, waitForTabToClose } from '@/core/claimQueue';
import { EPIC_PAUSE_MAX, EPIC_PAUSE_MIN, OTHER_TAB_SPACING } from '@/core/constants';
import type { FreeGame } from '@/core/types';

/** Tiny deterministic clock for pacing tests (no real timers). */
function makeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
    sleeps,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

const g = (platform: FreeGame['platform'], key: string): FreeGame => ({
  platform,
  key,
  title: key,
  url: `https://example.com/${key}`,
});

describe('epic pause', () => {
  it('stays inside 30-90 seconds', () => {
    expect(epicPauseMs(() => 0)).toBe(EPIC_PAUSE_MIN);
    expect(epicPauseMs(() => 1)).toBe(EPIC_PAUSE_MAX);
    expect(epicPauseMs(() => 0.5)).toBe(60_000);
  });
});

describe('waitForTabToClose keep-alive', () => {
  it('returns closed as soon as the tab is gone', async () => {
    const clock = makeClock();
    let calls = 0;
    const keepAlive = vi.fn();
    const res = await waitForTabToClose(7, {
      timeoutMs: 60_000,
      now: clock.now,
      sleep: clock.sleep,
      isClosed: async () => ++calls >= 3,
      keepAlive,
    });
    expect(res).toBe('closed');
    expect(keepAlive).not.toHaveBeenCalled();
  });

  it('calls the keep-alive API at most every 3 seconds during a long wait', async () => {
    const clock = makeClock();
    const keepAliveTimes: number[] = [];
    const res = await waitForTabToClose(7, {
      timeoutMs: 20_000,
      now: clock.now,
      sleep: clock.sleep,
      isClosed: async () => false,
      keepAlive: async () => {
        keepAliveTimes.push(clock.now());
      },
    });
    expect(res).toBe('timeout');
    expect(keepAliveTimes.length).toBeGreaterThanOrEqual(2);
    expect(keepAliveTimes[0]).toBeLessThanOrEqual(3000);
    for (let i = 1; i < keepAliveTimes.length; i++) {
      expect(keepAliveTimes[i]! - keepAliveTimes[i - 1]!).toBeLessThanOrEqual(3000);
    }
  });

  it('returns timeout at the deadline and never sleeps past it', async () => {
    const clock = makeClock();
    const res = await waitForTabToClose(1, {
      timeoutMs: 1000,
      now: clock.now,
      sleep: clock.sleep,
      isClosed: async () => false,
      keepAlive: async () => undefined,
    });
    expect(res).toBe('timeout');
    expect(clock.now()).toBeLessThanOrEqual(1000);
  });
});

describe('ClaimQueue', () => {
  it('runs Epic claims strictly one at a time with a pause after each', async () => {
    const clock = makeClock();
    const events: string[] = [];
    let releaseEpic!: () => void;
    const queue = new ClaimQueue({
      startTab: async (task) => {
        events.push(`start:${task.game.key}`);
      },
      waitTabDone: async (task) => {
        events.push(`wait:${task.game.key}`);
        await new Promise<void>((r) => {
          releaseEpic = () => {
            events.push(`done:${task.game.key}`);
            r();
          };
        });
      },
      sleep: clock.sleep,
      random: () => 0,
    });
    queue.enqueueMany([
      { platform: 'epic', game: g('epic', 'e1') },
      { platform: 'epic', game: g('epic', 'e2') },
    ]);
    // Let the pump start.
    await Promise.resolve();
    await Promise.resolve();
    expect(events).toEqual(['start:e1', 'wait:e1']);
    releaseEpic();
    // Wait for the pause to finish and the second tab to start.
    for (let i = 0; i < 20 && !events.includes('start:e2'); i++) await Promise.resolve();
    await vi.waitFor(() => expect(events).toContain('start:e2'));
    expect(events.indexOf('start:e2')).toBeGreaterThan(events.indexOf('done:e1'));
    expect(clock.sleeps).toContain(EPIC_PAUSE_MIN);
    releaseEpic();
    await queue.idle();
    expect(events).toEqual(['start:e1', 'wait:e1', 'done:e1', 'start:e2', 'wait:e2', 'done:e2']);
  });

  it('runs other stores one at a time and waits for each tab before the next', async () => {
    const clock = makeClock();
    const events: string[] = [];
    let release!: () => void;
    const queue = new ClaimQueue({
      startTab: async (task) => {
        events.push(`start:${task.game.key}@${clock.now()}`);
      },
      waitTabDone: async (task) => {
        events.push(`wait:${task.game.key}`);
        await new Promise<void>((r) => {
          release = () => {
            events.push(`done:${task.game.key}`);
            r();
          };
        });
      },
      sleep: clock.sleep,
      random: () => 0,
    });
    queue.enqueueMany([
      { platform: 'steam', game: g('steam', 's1') },
      { platform: 'gog', game: g('gog', 'g1') },
    ]);
    await vi.waitFor(() => expect(events).toEqual(['start:s1@0', 'wait:s1']));
    // The second tab must not open while the first claim tab is still open.
    await Promise.resolve();
    await Promise.resolve();
    expect(events.some((e) => e.startsWith('start:g1'))).toBe(false);
    release();
    await vi.waitFor(() => expect(events.some((e) => e.startsWith('start:g1'))).toBe(true));
    expect(events.findIndex((e) => e.startsWith('start:g1'))).toBeGreaterThan(events.indexOf('done:s1'));
    expect(clock.sleeps).toContain(OTHER_TAB_SPACING);
    release();
    await queue.idle();
    expect(events).toEqual(['start:s1@0', 'wait:s1', 'done:s1', `start:g1@${OTHER_TAB_SPACING}`, 'wait:g1', 'done:g1']);
  });

  it('reports queue progress for the popup', async () => {
    const clock = makeClock();
    const seen: string[] = [];
    const queue = new ClaimQueue({
      startTab: async () => undefined,
      waitTabDone: async () => undefined,
      sleep: clock.sleep,
      random: () => 0,
      onChange: (p) =>
        seen.push(
          `${p.current?.game.key ?? '-'}|${p.done}|${p.pending}|${p.total}|${p.queued.map((t) => t.game.key).join(',')}`,
        ),
    });
    queue.enqueueMany([
      { platform: 'steam', game: g('steam', 'a') },
      { platform: 'gog', game: g('gog', 'b') },
    ]);
    await queue.idle();
    expect(seen).toContain('a|0|2|2|b');
    expect(seen).toContain('b|1|1|2|');
    expect(seen[seen.length - 1]).toBe('-|0|0|0|');
  });

  it('keeps going when one tab fails to open', async () => {
    const clock = makeClock();
    const starts: string[] = [];
    const queue = new ClaimQueue({
      startTab: async (task) => {
        if (task.game.key === 'bad') throw new Error('tab failed');
        starts.push(task.game.key);
      },
      waitTabDone: async () => undefined,
      sleep: clock.sleep,
      random: () => 0,
    });
    queue.enqueueMany([
      { platform: 'steam', game: g('steam', 'bad') },
      { platform: 'steam', game: g('steam', 'good') },
    ]);
    await queue.idle();
    expect(starts).toEqual(['good']);
  });
});

describe('queue reliability regressions', () => {
  it('deduplicates active and waiting games across repeated clicks', async () => {
    const starts: string[] = [];
    const queue = new ClaimQueue({
      startTab: async task => { starts.push(`${task.platform}:${task.game.key}`); },
      waitTabDone: async () => undefined,
      sleep: async () => undefined,
      random: () => 0,
    });
    const a = { platform: 'steam' as const, game: g('steam', 'same') };
    const b = { platform: 'gog' as const, game: g('gog', 'same') };
    queue.enqueueMany([a, a, b]);
    queue.enqueue(a);
    queue.enqueue(b);
    await queue.idle();
    expect(starts).toEqual(['steam:same', 'gog:same']);
    queue.enqueue(a);
    await queue.idle();
    expect(starts).toHaveLength(3);
  });

  it('paces failed attempts before starting another game', async () => {
    const clock = makeClock();
    const starts: number[] = [];
    const queue = new ClaimQueue({
      startTab: async () => { starts.push(clock.now()); throw new Error('unavailable'); },
      waitTabDone: async () => undefined,
      sleep: clock.sleep,
      random: () => 0,
    });
    queue.enqueueMany(['a', 'b'].map(key => ({ platform: 'steam' as const, game: g('steam', key) })));
    await queue.idle();
    expect(starts).toEqual([0, OTHER_TAB_SPACING]);
  });
});
