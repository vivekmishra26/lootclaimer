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
  /** Tab that was opened for this task (set by startTab). */
  tabId?: number;
}

export interface QueueProgress {
  /** Task whose claim tab is open now, or null between tasks. */
  current: QueueTask | null;
  /** Tasks still waiting for their turn (the current task is not included). */
  queued: QueueTask[];
  /** Tasks that are waiting or in progress. */
  pending: number;
  /** Total tasks in this queue run. */
  total: number;
  /** Tasks finished. */
  done: number;
  /** Total tasks in the last finished queue run. */
  lastTotal?: number;
  /** When the last queue run finished, or null. */
  finishedAt?: number | null;
}

export interface ClaimQueueDeps {
  /** Open a tab and remember what it should claim. */
  startTab(task: QueueTask): Promise<void>;
  /** Wait until the claim tab finished, closed, or hit its hard cap. */
  waitTabDone(task: QueueTask): Promise<void>;
  sleep(ms: number): Promise<void>;
  random(): number;
  /** Optional progress callback for the popup. */
  onChange?(progress: QueueProgress): void;
}

export function epicPauseMs(random: () => number): number {
  return Math.round(EPIC_PAUSE_MIN + random() * (EPIC_PAUSE_MAX - EPIC_PAUSE_MIN));
}

/**
 * One sequential queue for every store. Each claim opens one tab and waits
 * until that tab finishes (or closes, or hits its cap), then the next task
 * starts. Epic tasks get a 30-90 s pause after each tab; other stores get a
 * short pause.
 */
export class ClaimQueue {
  private tasks: QueueTask[] = [];
  private pumping = false;
  private current: QueueTask | null = null;
  private total = 0;
  private done = 0;
  private lastTotal = 0;
  private finishedAt: number | null = null;

  constructor(private deps: ClaimQueueDeps) {}

  get pending(): number {
    return this.tasks.length + (this.current ? 1 : 0);
  }

  enqueue(task: QueueTask): boolean {
    return this.enqueueMany([task]) > 0;
  }

  enqueueMany(tasks: QueueTask[]): number {
    const same = (a: QueueTask, b: QueueTask) =>
      a.platform === b.platform && a.game.key === b.game.key;
    let added = 0;
    for (const task of tasks) {
      if (this.current && same(this.current, task)) continue;
      if (this.tasks.some(queued => same(queued, task))) continue;
      this.tasks.push(task);
      added += 1;
    }
    if (added === 0) return 0;
    this.total += added;
    this.report();
    void this.pump();
    return added;
  }

  private report(): void {
    this.deps.onChange?.({
      current: this.current,
      queued: this.tasks.slice(),
      pending: this.pending,
      total: this.total,
      done: this.done,
      lastTotal: this.lastTotal,
      finishedAt: this.finishedAt,
    });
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
        this.current = task;
        this.report();
        try {
          await this.deps.startTab(task);
          await this.deps.waitTabDone(task);
        } catch {
          // A failed tab open must not stop or accelerate the rest of the queue.
        }
        try {
          if (task.platform === 'epic') {
            await this.deps.sleep(epicPauseMs(this.deps.random));
          } else {
            await this.deps.sleep(OTHER_TAB_SPACING);
          }
        } catch {
          // A timer failure must not leave the queue locked.
        }
        this.current = null;
        this.done += 1;
        this.report();
      }
    } finally {
      const finished = this.done;
      this.pumping = false;
      this.current = null;
      this.total = 0;
      this.done = 0;
      if (finished > 0) {
        this.lastTotal = finished;
        this.finishedAt = Date.now();
      }
      this.report();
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
