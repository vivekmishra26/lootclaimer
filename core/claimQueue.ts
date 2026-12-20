import { browser } from 'wxt/browser';
import {
  EPIC_PAUSE_MAX,
  EPIC_PAUSE_MIN,
  KEEP_ALIVE_INTERVAL,
  OTHER_TAB_SPACING,
} from './constants.ts';
import type { FreeGame, PlatformId } from './types.ts';

export interface QueueTask {
  platform: PlatformId;
  game: FreeGame;
}

export interface ClaimQueueDeps {
  /** Open a tab and remember what it should claim. */
  startTab(task: QueueTask): Promise<void>;
  /** Epic only: wait until the tab reported, closed, or hit the hard cap. */
  waitEpicDone(task: QueueTask): Promise<void>;
  sleep(ms: number): Promise<void>;
  random(): number;
}

export function epicPauseMs(random: () => number): number {
  return Math.round(EPIC_PAUSE_MIN + random() * (EPIC_PAUSE_MAX - EPIC_PAUSE_MIN));
}

/**
 * One sequential queue. Epic claims run strictly one at a time with a 30-90 s pause.
 * Other stores open their tabs 3 s apart without waiting for the tab to finish.
 */
export class ClaimQueue {
  private tasks: QueueTask[] = [];
  private pumping = false;

  constructor(private deps: ClaimQueueDeps) {}

  get pending(): number {
    return this.tasks.length;
  }

  enqueue(task: QueueTask): void {
    this.tasks.push(task);
    void this.pump();
  }

  enqueueMany(tasks: QueueTask[]): void {
    this.tasks.push(...tasks);
    void this.pump();
  }

  /** Resolves when the queue is empty. */
  async idle(): Promise<void> {
    while (this.pumping || this.tasks.length > 0) {
      await Promise.resolve();
    }
  }

  private async pump(): Promise<void> {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.tasks.length > 0) {
        const task = this.tasks.shift()!;
        try {
          await this.deps.startTab(task);
          if (task.platform === 'epic') {
            await this.deps.waitEpicDone(task);
            await this.deps.sleep(epicPauseMs(this.deps.random));
          } else {
            await this.deps.sleep(OTHER_TAB_SPACING);
          }
        } catch {
          // A failed tab open must not stop the rest of the queue.
        }
      }
    } finally {
      this.pumping = false;
    }
  }
}

export interface WaitOptions {
  timeoutMs: number;
  pollMs?: number;
  keepAliveEveryMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** True when the tab is gone. Injectable for tests. */
  isClosed?: (tabId: number) => Promise<boolean>;
  keepAlive?: (tabId: number) => Promise<void>;
}

/**
 * Wait until a tab closes. During long waits it calls a cheap extension API
 * (tabs.get) at most every keep-alive interval so the MV3 worker stays alive.
 */
export async function waitForTabToClose(tabId: number, opts: WaitOptions): Promise<'closed' | 'timeout'> {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pollMs = opts.pollMs ?? 250;
  const keepAliveEvery = opts.keepAliveEveryMs ?? KEEP_ALIVE_INTERVAL;
  const isClosed = opts.isClosed ?? (async (id: number) => {
    try {
      await browser.tabs.get(id);
      return false;
    } catch {
      return true;
    }
  });
  const keepAlive = opts.keepAlive ?? (async (id: number) => {
    try {
      await browser.tabs.get(id);
    } catch {
      // Tab is gone; the next isClosed check handles it.
    }
  });

  const start = now();
  let lastKeepAlive = start;
  const deadline = start + opts.timeoutMs;

  for (;;) {
    if (await isClosed(tabId)) return 'closed';
    const t = now();
    if (t >= deadline) return 'timeout';
    if (t - lastKeepAlive >= keepAliveEvery) {
      await keepAlive(tabId);
      lastKeepAlive = now();
    }
    await sleep(Math.min(pollMs, Math.max(1, deadline - now())));
  }
}
