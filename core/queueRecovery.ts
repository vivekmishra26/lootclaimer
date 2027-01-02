import { isNewGiveaway, isOfferStop, reviewFromHistory, reviewReasons, type OfferStop } from './offerReview';
import type { FreeGame, PlatformId } from './types';

export type QueueJob = { queueId?: string; automatic?: boolean; id: string; platform: PlatformId; title: string } & (
  { kind: 'claim'; game: FreeGame } | { kind: 'redeem'; redemptionId: string }
);
export type JobResult = OfferStop | 'wheel-reward' | 'wheel-skipped' | 'claimed' | 'already-owned' | 'failed' | 'unconfirmed' | 'cancelled' | 'skipped';
export interface ActiveJob {
  job: QueueJob;
  attempt: string;
  phase: 'creating' | 'staged' | 'running' | 'human' | 'closing' | 'review';
  tabId?: number;
  url?: string;
  deadline: number;
  issued: boolean;
  documentId?: string;
  result?: JobResult;
  detail?: string;
  applied?: boolean;
  focused?: boolean;
  verificationPending?: boolean;
  certificationPending?: boolean;
  ageCheckPending?: boolean;
  reloaded?: boolean;
  skipped?: boolean;
  skipDeadline?: number;
  stageDeadline?: number;
  cancelling?: boolean;
}
export interface QueueRecord {
  version: 1;
  waiting: QueueJob[];
  skippedIds?: string[];
  blockedId?: string;
  active: ActiveJob | null;
  paused: boolean;
  reason: string | null;
  retryAt: number;
  // Older records used retryAt for both normal pacing and HTTP 429.
  rateLimitUntil?: number;
  failures: number;
  history: Array<{ job: QueueJob; skipped?: boolean; result: JobResult; detail?: string; at: number }>;
  total: number;
  done: number;
}
export const emptyQueue = (): QueueRecord => ({ version: 1, waiting: [], active: null, paused: false, reason: null, retryAt: 0, failures: 0, history: [], total: 0, done: 0 });
export function canSkip(job: QueueJob): boolean {
  return job.kind === 'claim' && job.game.extra?.wheel !== true;
}

export function canSkipActive(a: ActiveJob): boolean {
  return canSkip(a.job) && a.tabId != null &&
    (!a.result || (a.phase === 'review' && a.result === 'unconfirmed')) &&
    ['staged', 'running', 'human', 'review'].includes(a.phase);
}

const LOST_TAB = 'Cannot prove this tab still belongs to the queue. Close it yourself, then Recover.';
const CLOSE_FAILED = 'Tab could not be closed. Close it yourself or use Close task tab.';
const WAITING_CLOSE = 'Waiting for confirmed tab closure.';
const CLOSURE_HOLDS = [LOST_TAB, CLOSE_FAILED, WAITING_CLOSE];
const LEGACY_CANCEL = 'Cancelled. Active acquisitions remain unconfirmed unless reported.';
const STAGE_TIMEOUT = 'The task tab did not finish loading. Leave it open and choose Recover. No claim was sent.';
const LEGACY_STAGE_TIMEOUT = 'Staging tab ownership is uncertain. Close it yourself, then Recover.';

export type Ownership = 'owned' | 'absent' | 'unknown';
export type QueueTarget = { url: string } | { blocked: string; signedOut?: boolean; skipAutomatic?: boolean } | { alreadyOwned: true };
export interface QueueDeps {
  load(): Promise<QueueRecord>;
  save(record: QueueRecord): Promise<void>;
  now(): number;
  id(): string;
  random(): number;
  stage(attempt: string): Promise<number>;
  findStage(attempt: string): Promise<number[]>;
  target(job: QueueJob, handoff?: boolean): Promise<QueueTarget>;
  navigate(tab: number, url: string): Promise<void>;
  inspect(active: ActiveJob): Promise<Ownership>;
  remove(tab: number): Promise<void>;
  showTask?(tab: number, url: string, attempt: string): Promise<boolean>;
  focus(tab: number): Promise<void>;
  wake(at: number, alarmAt?: number): Promise<void>;
  changed(record: QueueRecord, fault?: string): Promise<void>;
  apply(job: QueueJob, result: JobResult): Promise<void>;
}

/** Server deadlines are never shortened; fallback is bounded exponential backoff with jitter. */
export function retryDeadline(value: string | undefined, now: number, failures: number, random: () => number): number {
  const maxDeadline = now + 24 * 60 * 60_000;
  if (typeof value === 'string' && value && /^\d+(?:\.\d+)?$/.test(value.trim())) {
    const deadline = now + Number(value) * 1000;
    if (Number.isFinite(deadline)) return Math.min(deadline, maxDeadline);
  }
  if (typeof value === 'string' && value && !/^[+-]?\d/.test(value.trim())) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return Math.min(Math.max(parsed, now), maxDeadline);
  }
  const base = Math.min(60 * 60_000, 30_000 * 2 ** Math.min(failures, 7));
  return now + Math.round(base * (0.8 + random() * 0.2));
}

function hasValidRetryAfter(value: string | undefined): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Number.isFinite(Number(trimmed));
  return !/^[+-]?\d/.test(trimmed) && Number.isFinite(Date.parse(trimmed));
}

function compactJob(job: QueueJob): QueueJob {
  if (job.kind !== 'claim') return { ...job };
  const safeGame: FreeGame = {
    platform: job.game.platform,
    key: job.game.key,
    title: job.game.title,
    url: job.game.url,
    ...(job.game.startDate !== undefined ? { startDate: job.game.startDate } : {}),
    ...(job.game.endDate !== undefined ? { endDate: job.game.endDate } : {}),
    ...(job.game.extra?.wheel === true ? { extra: { wheel: true } } : {}),
  };
  return {
    id: job.id,
    platform: job.platform,
    title: job.title,
    kind: 'claim',
    game: safeGame,
    ...(job.queueId ? { queueId: job.queueId } : {}),
    ...(job.automatic !== undefined ? { automatic: job.automatic } : {}),
  };
}

const MAX_RESOLVED_HISTORY = 200;

/** One serialized writer. Every irreversible side effect follows a durable intent write. */
export class QueueCoordinator {
  private record = emptyQueue();
  private initialized = false;
  private chain: Promise<unknown> = Promise.resolve();
  private fault: string | undefined;
  private failedReportAttempt?: string;
  constructor(private deps: QueueDeps) {}
  get error(): string | undefined { return this.fault; }
  snapshot(): QueueRecord { return structuredClone(this.record); }
  private async persist(): Promise<void> {
    await this.deps.save(structuredClone(this.record));
    await this.deps.changed(this.snapshot());
  }
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(async () => {
      try {
        if (!this.initialized) {
          const saved = await this.deps.load();
          if (saved.version !== 1 || !Array.isArray(saved.waiting) || !Array.isArray(saved.history)) throw new Error('Unsupported queue record');
          this.record = saved;
          this.initialized = true;
          // Upgrade an existing queue without changing task identity or restarting it.
          let upgraded = false;
          if (!saved.active && (saved.reason === LEGACY_CANCEL ||
              (!saved.waiting.length && CLOSURE_HOLDS.includes(saved.reason ?? '')))) {
            saved.paused = false;
            saved.reason = null;
            upgraded = true;
          }
          for (const job of saved.waiting) {
            if (!job.queueId) { job.queueId = this.deps.id(); upgraded = true; }
          }
          if (saved.active && !saved.active.job.queueId) {
            saved.active.job.queueId = this.deps.id();
            upgraded = true;
          }
          if (upgraded) await this.persist();
          // A persisted intent without a tab can only own the unique extension staging page.
          if (this.record.active?.phase === 'creating') {
            const ids = await this.deps.findStage(this.record.active.attempt);
            if (ids.length === 1) {
              this.record.active.tabId = ids[0];
              this.record.active.phase = 'staged';
            } else {
              this.record.active.phase = 'review';
              this.record.active.result = 'unconfirmed';
              this.record.paused = true;
              this.record.reason = 'Interrupted tab creation. Review the queue before continuing.';
            }
            await this.persist();
          }
          const active = this.record.active;
          // The running intent is persisted before tabs.update. If that operation
          // was interrupted, only the exact original staging page may be recovered.
          if (active?.phase === 'running' && !active.issued && !active.result && active.tabId != null) {
            const ids = await this.deps.findStage(active.attempt);
            if (ids.length === 1 && ids[0] === active.tabId) {
              if (this.record.paused) {
                active.phase = 'staged';
                await this.persist();
              } else {
                await this.hold(STAGE_TIMEOUT);
              }
            }
          }
          if (active?.phase === 'running' && active.issued && !active.result &&
              active.attempt === this.failedReportAttempt) {
            active.result = 'unconfirmed';
            await this.hold('Could not save the result. Check the store library before retrying.');
          }
          this.failedReportAttempt = undefined;
          const preserveHuman =
            active?.phase === 'human' &&
            this.record.paused &&
            (active.verificationPending ||
              active.ageCheckPending ||
              (active.certificationPending && active.issued && !active.result));
          if (active && !preserveHuman &&
              ['running', 'human'].includes(active.phase) && (!active.issued || await this.deps.inspect(active) === 'unknown')) {
            active.result = 'unconfirmed';
            await this.hold('Interrupted task or changed document. Check the store library and close the tab before retrying.');
          }
        }
        if (this.fault) throw new Error(this.fault);
        return await fn();
      } catch (error) {
        // A failed outcome write leaves the persisted task looking like a live
        // dispatch. Recovery must not wait for a report that was already sent.
        const failed = this.record.active;
        if (failed?.issued && failed.result && !failed.applied) this.failedReportAttempt = failed.attempt;
        this.fault = 'Queue stopped: storage or browser operation failed. Use Recover after checking the open tab.';
        await this.deps.changed(this.snapshot(), this.fault).catch(() => {});
        throw error;
      }
    });
    this.chain = run.catch(() => {});
    return run;
  }
  initialize(): Promise<void> {
    return this.serial(async () => {
      // Repair the popup projection after updates or interruption between the two writes.
      await this.deps.changed(this.snapshot());
      await this.advance();
    });
  }
  enqueue(jobs: QueueJob[], explicitRetry = false, retryToken?: string): Promise<number> {
    return this.serial(async () => {
      let added = 0;
      const continuing = !!this.record.active || this.record.waiting.length > 0;
      for (const job of jobs) {
        if (this.record.active?.job.id === job.id || this.record.waiting.some(j => j.id === job.id)) continue;
        const previous = this.record.history.find(h => h.job.id === job.id);
        // Failed/uncertain work requires a deliberate retry, never a scheduled replay.
        const review = previous && reviewFromHistory(previous);
        if (retryToken !== undefined && retryToken !== review?.token) continue;
        const newOffer = review && job.kind === 'claim' && isNewGiveaway(review, job.game, this.deps.now());
        if (previous && !newOffer && previous.result !== 'skipped' &&
            (!explicitRetry || ['claimed', 'already-owned'].includes(previous.result))) continue;
        if (continuing && this.record.skippedIds?.includes(job.id) && !explicitRetry) continue;
        if (!this.record.active && !this.record.waiting.length) {
          this.record.total = 0; this.record.done = 0; this.record.skippedIds = [];
        }
        this.record.waiting.push({ ...job, queueId: this.deps.id() }); this.record.total++; added++;
      }
      await this.persist();
      await this.advance();
      return added;
    });
  }
  // The popup sends the specific queue entry or active attempt it displayed. A stale
  // click cannot remove the next game, or a later retry with the same store key.
  skip(token: string): Promise<boolean> {
    return this.serial(async () => {
      if (!token) return false;
      const r = this.record;
      const index = r.waiting.findIndex(j => j.queueId === token);
      if (index >= 0) {
        const job = r.waiting[index]!;
        if (!canSkip(job)) return false;
        r.waiting.splice(index, 1);
        this.remember(job, 'skipped', true);
        r.done++;
        if (r.blockedId === token || (!r.active && !r.waiting.length)) {
          delete r.blockedId;
          r.paused = false; r.reason = null;
        }
        await this.persist();
        if (!r.active) await this.advance();
        return true;
      }
      const a = r.active;
      if (!a || a.attempt !== token || !canSkipActive(a)) return false;

      // Once handed to the store, a request might already have reached its server.
      // Never turn that uncertainty into success or schedule a silent retry.
      const uncertain = a.result === 'unconfirmed' || a.issued || r.history.some(h => h.job.id === a.job.id && h.result === 'unconfirmed');
      a.skipped = true;
      a.result = uncertain ? 'unconfirmed' : 'skipped';
      if (uncertain) a.detail = 'The store may have received this claim. Check its library before retrying.';
      a.applied = true;
      if (a.phase === 'human' || a.phase === 'review' || !r.waiting.length) {
        r.paused = false; r.reason = null;
      }
      if (!a.issued && (a.phase === 'running' || a.phase === 'staged')) a.skipDeadline = this.deps.now() + 10000;
      a.phase = 'closing';
      await this.persist();
      await this.advance();
      return true;
    });
  }
  private remember(job: QueueJob, result: JobResult, skipped?: boolean, detail?: string) {
    const r = this.record;
    if (skipped) {
      const skippedIds = (r.skippedIds ??= []);
      if (!skippedIds.includes(job.id)) skippedIds.push(job.id);
      // Skipping a retry before dispatch must not erase the original reason for review.
      const prior = r.history.find(h => h.job.id === job.id);
      const review = prior && reviewFromHistory(prior);
      if (result === 'skipped' && review && job.kind === 'claim' && !isNewGiveaway(review, job.game, this.deps.now())) {
        result = review.cause;
        detail = reviewReasons[review.cause];
      }
    }
    const next = [{ job: compactJob(job), result, ...(skipped ? { skipped } : {}), ...(detail ? { detail } : {}), at: this.deps.now() },
      ...r.history.filter(h => h.job.id !== job.id)];
    let resolved = 0;
    r.history = next.filter(entry => {
      const isResolved = entry.result === 'claimed' || entry.result === 'already-owned' || entry.result === 'skipped';
      if (!isResolved) return true;
      return resolved++ < MAX_RESOLVED_HISTORY;
    });
  }
  private spacing(job: QueueJob): number { return job.platform === 'epic' ? Math.round(30_000 + this.deps.random() * 60_000) : 1500; }
  private async hold(reason: string, phase: ActiveJob['phase'] = 'review'): Promise<void> {
    this.record.paused = true; this.record.reason = reason;
    if (this.record.active) this.record.active.phase = phase;
    await this.persist();
  }
  private async finish(): Promise<void> {
    const a = this.record.active!;
    const result = a.result ?? 'unconfirmed';
    this.remember(a.job, result, a.skipped, a.detail);
    this.record.rateLimitUntil ??= this.record.failures ? this.record.retryAt : 0;
    if ((result === 'claimed' || result === 'already-owned') && this.record.rateLimitUntil <= this.deps.now()) {
      this.record.failures = 0;
    }
    this.record.retryAt = Math.max(this.record.retryAt, this.deps.now() + this.spacing(a.job));
    this.record.active = null; this.record.done++;
    const releaseWaitingClose =
      this.record.reason === WAITING_CLOSE &&
      a.applied &&
      (result !== 'unconfirmed' || canSkip(a.job));
    // Older versions replaced the cancellation message with a closure error.
    // Only clear that hold after absence is proven, never on an unknown tab.
    if ((a.cancelling && this.record.reason !== 'Paused by you.') ||
        releaseWaitingClose ||
        (!this.record.waiting.length && CLOSURE_HOLDS.includes(this.record.reason ?? ''))) {
      this.record.paused = false;
      this.record.reason = null;
    } else if (this.record.reason === LOST_TAB || this.record.reason === CLOSE_FAILED) {
      this.record.reason = 'Previous task tab closed. Review recent results before resuming.';
    }
    await this.persist();
    await this.deps.wake(this.record.retryAt);
  }
  private async advance(): Promise<void> {
    const a = this.record.active;
    if (a) {
      if (a.tabId == null) return; // Uncertain creation: explicit reconciliation required.
      if (a.result && a.phase === 'closing' && !a.applied) {
        await this.deps.apply(a.job, a.result); a.applied = true; await this.persist();
      }
      const ownership = await this.deps.inspect(a);
      if (ownership === 'absent') {
        if (!a.result) { a.result = 'unconfirmed'; this.record.paused = true; this.record.reason = 'Tab closed without a confirmed outcome. Review before resuming.'; }
        await this.finish(); return;
      }
      if (a.phase === 'closing') {
        if (ownership !== 'owned' && a.skipDeadline && a.skipDeadline > this.deps.now()) {
          // The page is still loading. Let its bridge prove ownership without starting a claim.
          await this.deps.wake(a.skipDeadline);
          return;
        }
        if (ownership !== 'owned') { await this.hold(LOST_TAB, 'closing'); return; }
        try { await this.deps.remove(a.tabId); } catch { await this.hold(CLOSE_FAILED, 'closing'); return; }
        if (await this.deps.inspect(a) !== 'absent') { await this.hold(WAITING_CLOSE, 'closing'); return; }
        await this.finish(); return;
      }
      if (a.phase === 'staged' && !this.record.paused) {
        if (ownership !== 'owned') {
          // Firefox can resolve tabs.create while the new tab still shows about:blank.
          // Wait outside the serialized writer so Pause and Skip remain responsive.
          const now = this.deps.now();
          const firstWait = a.stageDeadline == null;
          const deadline = a.stageDeadline ?? now + 10_000;
          if (firstWait) {
            a.stageDeadline = deadline;
            await this.persist();
          }
          if (now >= deadline) await this.hold(STAGE_TIMEOUT);
          else await this.deps.wake(Math.min(now + 250, deadline), firstWait ? deadline : 0);
          return;
        }
        delete a.stageDeadline;
        a.phase = 'running'; await this.persist();
        await this.deps.navigate(a.tabId, a.url!);
        await this.deps.wake(a.deadline); return;
      }
      if (this.deps.now() >= a.deadline && a.phase === 'running') {
        a.result = 'unconfirmed';
        await this.hold('Timed out without confirmation. Check the store library; close the task tab before retrying.');
      }
      return;
    }
    if (this.record.paused || !this.record.waiting.length) return;
    if (this.record.retryAt > this.deps.now()) { await this.deps.wake(this.record.retryAt); return; }
    const job = this.record.waiting[0]!;
    const target = await this.deps.target(job);
    if ('blocked' in target) {
      // Only untouched automatic offers may be skipped here. Never discard a
      // live task, redemption, human challenge, or uncertain submission.
      if (target.skipAutomatic && job.automatic && canSkip(job)) {
        this.record.waiting.shift();
        this.remember(job, 'skipped', true, target.blocked);
        this.record.done++;
        await this.persist();
        if (this.record.waiting.length) await this.deps.wake(this.deps.now() + 250);
        return;
      }
      this.record.blockedId = job.queueId;
      await this.hold(target.blocked);
      return;
    }
    this.record.waiting.shift();
    if ('alreadyOwned' in target) {
      // A scan may have confirmed ownership while the job was waiting.
      // The Library write already succeeded, so no store tab is needed.
      this.record.active = { job, attempt: this.deps.id(), phase: 'closing', result: 'already-owned',
        applied: true, issued: false, deadline: this.deps.now() };
      await this.finish();
      return;
    }
    const active: ActiveJob = { job, attempt: this.deps.id(), phase: 'creating', url: target.url, deadline: this.deps.now() + (job.platform === 'epic' ? 900_000 : 180_000), issued: false };
    this.record.active = active;
    await this.persist();
    // A rejected create is ambiguous: keep the persisted intent; recovery finds its marker.
    active.tabId = await this.deps.stage(active.attempt);
    active.phase = 'staged'; await this.persist();
    await this.advance();
  }
  tick(): Promise<void> { return this.serial(() => this.advance()); }
  ready(tab: number, url: string, documentId?: string): Promise<ActiveJob | null> {
    return this.serial(async () => {
      const a = this.record.active;
      if (!a || a.tabId !== tab || a.phase !== 'running' || a.issued || this.record.paused || !sameTaskPage(a.url, url)) return null;
      // Recheck at handoff as preferences or ownership can change during navigation.
      const target = await this.deps.target(a.job, true);
      // A task page reports login before requesting its assignment. Give a
      // signed-out document a verification lease only, never a claim or code.
      if ('blocked' in target && target.signedOut) {
        a.verificationPending = true;
        await this.hold('Signed out. Sign in on the task tab, then Continue on tab.', 'human');
        if (!a.focused) {
          a.focused = true;
          await this.persist();
          try { await this.deps.focus(tab); } catch { /* Tab may have closed. */ }
        }
        return null;
      }
      if (!('url' in target) || !sameTaskPage(target.url, url)) {
        await this.hold('blocked' in target ? target.blocked : 'Offer changed during navigation. Close the task and check the listing.');
        return null;
      }
      if (this.deps.now() >= a.deadline) {
        await this.hold('The task timed out before dispatch. Check the store before retrying.');
        return null;
      }
      a.issued = true; a.documentId = documentId; await this.persist();
      return structuredClone(a);
    });
  }
  accepts(tab: number | undefined, url: string | undefined, attempt: unknown, documentId?: string): boolean {
    const a = this.record.active;
    return !!a && a.tabId === tab && a.issued && a.attempt === attempt && sameTaskPage(a.url, url) && (!a.documentId || a.documentId === documentId);
  }
  // Verification can replace the document. Restore the pause controls only on the
  // original task tab and product path. No game or action is assigned until Continue.
  verificationLease(tab: number, url: string): string | null {
    const a = this.record.active;
    return a?.phase === 'human' && (a.verificationPending || a.ageCheckPending) && this.record.paused &&
      a.tabId === tab && sameTaskPage(a.url, url) && !a.result ? a.attempt : null;
  }
  ageCheckLease(tab: number, url: string): string | null {
    const a = this.record.active;
    if (!a || a.tabId !== tab || a.phase !== 'running' || a.issued || this.record.paused ||
        a.job.kind !== 'claim' || a.job.platform !== 'steam') return null;
    try {
      const expected = new URL(a.url ?? '');
      const actual = new URL(url);
      if (expected.origin !== 'https://store.steampowered.com' || actual.origin !== expected.origin) return null;
      const app = expected.pathname.replace(/\/$/, '').match(/^\/app\/(\d+)(?:\/[^/]+)?$/);
      const age = actual.pathname.replace(/\/$/, '').match(/^\/agecheck\/app\/(\d+)$/);
      return app && age && app[1] === age[1] ? a.attempt : null;
    } catch { return null; }
  }
  holdAgeCheck(tab: number, url: string, attempt: string): Promise<boolean> {
    return this.serial(async () => {
      if (this.ageCheckLease(tab, url) !== attempt) return false;
      const a = this.record.active!;
      a.ageCheckPending = true;
      await this.hold('Steam age check required. Complete it on Steam, then choose Continue on tab.', 'human');
      if (!a.focused) {
        a.focused = true;
        await this.persist();
        try { await this.deps.focus(tab); } catch { /* Tab may have closed or lost focus permission. */ }
      }
      return true;
    });
  }
  restoreHumanHold(before: ActiveJob, message: string): Promise<void> {
    return this.serial(async () => {
      const a = this.record.active;
      if (!a || a.attempt !== before.attempt || a.phase !== 'running' || a.issued || a.result) return;
      a.issued = before.issued;
      a.documentId = before.documentId;
      if (before.verificationPending) a.verificationPending = true;
      if (before.certificationPending) a.certificationPending = true;
      if (before.ageCheckPending) a.ageCheckPending = true;
      await this.hold(message, 'human');
    });
  }
  resetRateLimitFailures(): Promise<void> {
    return this.serial(async () => {
      const r = this.record;
      if (!r.failures) return;
      const limit = r.rateLimitUntil ?? r.retryAt;
      if (limit > this.deps.now()) return;
      r.failures = 0;
      await this.persist();
    });
  }
  skippedLease(tab: number, url: string): string | null {
    const a = this.record.active;
    return a?.phase === 'closing' && a.skipped && !a.issued && a.tabId === tab &&
      sameTaskPage(a.url, url) ? a.attempt : null;
  }
  report(tab: number, attempt: string, outcome: { kind: string; retryAfter?: string; reason?: string }, url: string, documentId?: string): Promise<boolean> {
    return this.serial(async () => {
      const a = this.record.active;
      if (!this.accepts(tab, url, attempt, documentId) || !a || !['running', 'human'].includes(a.phase)) return false;
      if (outcome.kind === 'needs-user' || outcome.kind === 'signed-out') {
        a.certificationPending = a.job.kind === 'claim' && a.job.platform === 'epic' &&
          outcome.kind === 'needs-user' && outcome.reason === 'age-check';
        a.verificationPending = outcome.kind === 'needs-user' && outcome.reason === 'security-check' &&
          (a.job.platform === 'itch' || a.job.platform === 'fab') && a.job.kind === 'claim';
        await this.hold(a.verificationPending ? 'Complete security verification in the task tab without refreshing. When the item returns, choose Continue on tab.' : outcome.kind === 'signed-out' ? 'Signed out. Sign in on the task tab, then Continue on tab.' :
          a.job.platform === 'epic' && outcome.reason === 'age-check' ?
            'On Epic, select Add to library only if the total is zero, you meet the age requirement and agree to the terms. We’ll check for confirmation for 10 minutes. You can also check again or skip.' :
          a.job.platform==='fab' ? 'Choose your license on Fab. Verify the total is zero. After adding the asset, use Continue on tab to check ownership.' : a.job.kind==='redeem' && a.job.platform==='steam' ? 'Review the key and Steam agreement. If you agree, check the box on Steam, then choose Continue on tab here.' : 'Needs action. Complete the challenge, then Continue on tab.', 'human');
        if (!a.focused) {
          a.focused = true;
          await this.persist();
          try { await this.deps.focus(tab); } catch { /* Tab may have closed or lost focus permission. */ }
        }
        return true;
      }
      if (outcome.kind === 'reload-once') {
        if (a.job.platform === 'epic' && !a.reloaded) {
          // The adapter only returns this before submitting a checkout.
          a.reloaded = true;
          a.issued = false;
          a.documentId = undefined;
          await this.persist();
          return true;
        }
        return false;
      }
      if (outcome.kind === 'rate-limited') {
        this.setRateLimit(outcome.retryAfter);
        a.result = 'unconfirmed';
        await this.hold('Store rate limit. Check the library before an explicit retry after the cooldown.');
        await this.deps.wake(this.record.retryAt); return true;
      }
      const kind = outcome.kind;
      if (a.phase === 'human' && a.certificationPending && (kind === 'claimed' || kind === 'already-owned') &&
          this.record.reason !== 'Paused by you.') {
        this.record.paused = false;
        this.record.reason = null;
      }
      delete a.certificationPending;
      a.result = isOfferStop(kind) || kind === 'wheel-reward' || kind === 'wheel-skipped' ||
        kind === 'claimed' || kind === 'already-owned' || kind === 'unconfirmed' ? kind : 'failed';
      if (isOfferStop(a.result) || a.result === 'failed' || a.result === 'unconfirmed') {
        a.detail = reviewReasons[a.result];
      } else if (a.result === 'wheel-skipped') {
        a.detail = 'No verified free spin was available.';
      } else if (a.result === 'wheel-reward') {
        a.detail = 'Wheel prize confirmed. Check saved codes for Steam keys.';
      }
      // A final report closes this game. Its history prevents replay. Other games
      // can proceed only after verified closure. Rate limits and human holds stay paused.
      if (a.result === 'unconfirmed' && !canSkip(a.job)) {
        this.record.paused = true;
        this.record.reason = 'Acquisition unconfirmed. Check the store library before retrying.';
      }
      a.phase = 'closing'; await this.persist(); await this.advance(); return true;
    });
  }
  private setRateLimit(retryAfter?: string) {
    const r = this.record;
    const previous = r.rateLimitUntil ?? (r.failures ? r.retryAt : 0);
    const usedHeader = hasValidRetryAfter(retryAfter);
    const failures = usedHeader ? r.failures : r.failures++;
    r.rateLimitUntil = Math.max(previous, retryDeadline(retryAfter, this.deps.now(), failures, this.deps.random));
    r.retryAt = Math.max(r.retryAt, r.rateLimitUntil);
  }
  rateLimit(retryAfter?: string): Promise<void> {
    return this.serial(async () => {
      this.setRateLimit(retryAfter);
      await this.persist(); await this.deps.wake(this.record.retryAt);
    });
  }
  // An explicit popup action may show a matching task for manual review. It
  // never issues another assignment or grants permission to close the tab.
  showTask(attempt: string): Promise<boolean> {
    return this.serial(async () => {
      const a = this.record.active;
      if (!a || a.attempt !== attempt || !this.record.paused || a.tabId == null || !a.url) return false;
      return this.deps.showTask?.(a.tabId, a.url, attempt) ?? false;
    });
  }
  focus(tab: number, url: string, attempt: string, documentId?: string): Promise<void> {
    return this.serial(async () => {
      const a = this.record.active;
      if (!a || !this.accepts(tab, url, attempt, documentId) || a.focused) return;
      a.focused = true; await this.persist(); await this.deps.focus(tab);
    });
  }
  control(action: 'pause' | 'resume' | 'cancel' | 'close' | 'continue' | 'recover'): Promise<void> {
    // Recovery reloads the durable record; never trusts a failed write's in-memory assignment.
    return this.serialControl(action);
  }
  private serialControl(action: 'pause' | 'resume' | 'cancel' | 'close' | 'continue' | 'recover'): Promise<void> {
    if (action === 'recover') {
      const reset = this.chain.then(() => { this.initialized = false; this.fault = undefined; });
      this.chain = reset;
    }
    return this.serial(async () => {
      const a = this.record.active;
      if (action === 'pause' || action === 'resume' || action === 'cancel') delete this.record.blockedId;
      if (action === 'pause') await this.hold('Paused by you.', a?.phase);
      if (action === 'resume') {
        if (a && ['review', 'human', 'closing'].includes(a.phase)) return;
        this.record.paused = false; this.record.reason = null; await this.persist();
      }
      if (action === 'continue' && a?.phase === 'human') {
        if (await this.deps.inspect(a) !== 'owned') { await this.hold('Document changed. Check the store library and close the tab before retrying.'); return; }
        // Explicit consent to re-check the same page. Never available for uncertain submissions.
        delete a.verificationPending;
        delete a.certificationPending;
        delete a.ageCheckPending;
        this.record.paused = false; this.record.reason = null; a.phase = 'running'; a.issued = false; a.documentId = undefined;
        a.deadline = this.deps.now() + (a.job.platform === 'epic' ? 900_000 : 180_000); await this.persist();
        await this.deps.wake(a.deadline);
      }
      if (action === 'cancel') {
        this.record.waiting = [];
        this.record.paused = !!a;
        this.record.reason = a ? 'Cancelling the current task and closing its tab…' : null;
        if (a) {
          a.cancelling = true;
          if (a.tabId == null) {
            const ids = await this.deps.findStage(a.attempt);
            if (ids.length === 0) { a.result ??= 'unconfirmed'; await this.finish(); return; }
            if (ids.length === 1) { a.tabId = ids[0]; }
            else {
              await this.hold('Multiple staging tabs match this attempt. Close them yourself, then Recover.', 'review');
              return;
            }
          }
          if (!a.issued && !a.result && canSkip(a.job) && (['staged', 'running'].includes(a.phase) || (a.phase === 'human' && a.verificationPending))) {
            a.skipped = true;
            a.result = 'skipped';
            a.skipDeadline = this.deps.now() + 10000;
          }
          a.result ??= 'unconfirmed';
          a.phase = 'closing';
        }
        await this.persist();
      }
      if (action === 'close' && a) { a.result ??= 'unconfirmed'; a.phase = 'closing'; await this.persist(); }
      if (action === 'recover' && a?.phase === 'review' && !a.issued && !a.result && a.tabId != null &&
          (this.record.reason === STAGE_TIMEOUT || this.record.reason === LEGACY_STAGE_TIMEOUT)) {
        const ids = await this.deps.findStage(a.attempt);
        if (ids.length === 1 && ids[0] === a.tabId) {
          const target = await this.deps.target(a.job);
          if ('alreadyOwned' in target) {
            a.result = 'already-owned';
            a.applied = true;
            a.phase = 'closing';
            this.record.paused = false;
            this.record.reason = null;
            await this.persist();
            await this.advance();
            return;
          }
          if (!('url' in target) || target.url !== a.url) {
            await this.hold('blocked' in target ? target.blocked : 'The offer changed. Skip this game and scan again.');
            return;
          }
          a.phase = 'staged';
          delete a.stageDeadline;
          a.deadline = this.deps.now() + (a.job.platform === 'epic' ? 900_000 : 180_000);
          this.record.paused = false;
          this.record.reason = null;
          await this.persist();
        }
      }
      if (action === 'recover' && a?.tabId == null && a) {
        const ids = await this.deps.findStage(a.attempt);
        if (ids.length === 0) { a.result = 'unconfirmed'; await this.finish(); }
        else if (ids.length === 1) { a.tabId = ids[0]; await this.persist(); }
        else { await this.hold('Multiple staging tabs match this attempt. Close them yourself, then Recover.', 'review'); return; }
      }
      await this.advance();
    });
  }
}

export function sameOrigin(a?: string, b?: string): boolean {
  try { return !!a && !!b && new URL(a).origin === new URL(b).origin; } catch { return false; }
}

export function sameTaskPage(a?: string, b?: string): boolean {
  try {
    if (!sameOrigin(a, b)) return false;
    const path = (raw: string) => {
      const url = new URL(raw);
      const value = url.pathname.replace(/\/$/, '');
      // Steam adds or changes the title slug on the same numeric app page.
      // Never accept a different app ID, package, age gate or checkout route.
      if (url.origin === 'https://store.steampowered.com') {
        const app = value.match(/^\/app\/(\d+)(?:\/[^/]+)?$/);
        if (app) return '/app/' + app[1];
      }
      if (url.origin === 'https://www.gog.com') {
        if (!value || /^\/[a-z]{2}(?:-[a-z]{2})?$/i.test(value)) return '/';
        const game = value.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?game\/([^/]+)$/i);
        if (game) return '/game/' + game[1];
      }
      // Epic now redirects localized offer links to the same slug with ?lang=…
      return url.origin === 'https://store.epicgames.com'
        ? value.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/(?:p\/|bundle\/|redeem$))/i, '') : value;
    };
    return path(a!) === path(b!);
  } catch { return false; }
}
