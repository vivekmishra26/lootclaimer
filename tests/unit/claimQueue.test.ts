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
      waitEpicDone: async (task) => {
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

  it('opens other stores 3 seconds apart without waiting for the tab to finish', async () => {
    const clock = makeClock();
    const starts: string[] = [];
    const waitEpicDone = vi.fn(async () => undefined);
    const queue = new ClaimQueue({
      startTab: async (task) => {
        starts.push(`${task.game.key}@${clock.now()}`);
      },
      waitEpicDone,
      sleep: clock.sleep,
      random: () => 0,
    });
    queue.enqueueMany([
      { platform: 'steam', game: g('steam', 's1') },
      { platform: 'gog', game: g('gog', 'g1') },
    ]);
    await queue.idle();
    expect(starts[0]).toBe('s1@0');
    expect(starts[1]).toBe(`g1@${OTHER_TAB_SPACING}`);
    expect(waitEpicDone).not.toHaveBeenCalled();
  });

  it('keeps going when one tab fails to open', async () => {
    const clock = makeClock();
    const starts: string[] = [];
    const queue = new ClaimQueue({
      startTab: async (task) => {
        if (task.game.key === 'bad') throw new Error('tab failed');
        starts.push(task.game.key);
      },
      waitEpicDone: async () => undefined,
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
