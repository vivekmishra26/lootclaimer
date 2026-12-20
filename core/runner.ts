import type { StoreAdapter } from './adapter.ts';
import { isAttemptDue, isClaimed, isRegionUnavailable } from './attempts.ts';
import { isStoreRunnable } from './permissions.ts';
import { checkSkipRules } from './skipRules.ts';
import type { AccessGroupId, ClaimOutcome, FreeGame, ListResult } from './types.ts';
import type { HealthRecord, RunState, RunSummary, StorageSchema } from './storage.ts';
import { classifyError, errorMessage } from './errors.ts';
import { describeError, healthRecord, statusFromError } from './health.ts';

export interface RunOptions {
  force?: boolean;
  listOnly?: boolean;
  /** Automatic run (alarm). Manual runs cancel the first-install grace. */
  automatic?: boolean;
}

export interface SkippedGame {
  game: FreeGame;
  reason: 'claimed' | 'attempted' | 'unavailable' | 'mature' | 'review' | 'eligibility';
}

export interface FilterResult {
  claimable: FreeGame[];
  skipped: SkippedGame[];
}

/** Pure filter: claimed, already attempted today, region-blocked, and user skip rules. */
export function filterClaimable(
  platform: FreeGame['platform'],
  state: Pick<StorageSchema, 'claimed' | 'attempts' | 'unavailable' | 'settings' | 'games'>,
  current: FreeGame[],
  now: number,
): FilterResult {
  const claimable: FreeGame[] = [];
  const skipped: SkippedGame[] = [];
  for (const game of current) {
    if (isClaimed(state.claimed, platform, game.key)) {
      skipped.push({ game, reason: 'claimed' });
      continue;
    }
    if (isRegionUnavailable(state.unavailable, platform, game.key)) {
      skipped.push({ game, reason: 'unavailable' });
      continue;
    }
    // Unknown eligibility (for example Luna) is never treated as unclaimed.
    if (game.extra?.unknownEligibility === true || game.extra?.claimedInLuna === true) {
      skipped.push({ game, reason: game.extra?.claimedInLuna === true ? 'claimed' : 'eligibility' });
      continue;
    }
    const lastAttempt = state.attempts[platform]?.[game.key] ?? null;
    if (!isAttemptDue(lastAttempt, game, now)) {
      skipped.push({ game, reason: 'attempted' });
      continue;
    }
    const decision = checkSkipRules(game, {
      mature: state.settings.skipMature,
      steamReviewThreshold: state.settings.steamReviewThreshold,
    });
    if (decision.skip) {
      skipped.push({ game, reason: decision.reason });
      continue;
    }
    claimable.push(game);
  }
  return { claimable, skipped };
}

export interface RunnerDeps {
  adapters: StoreAdapter[];
  getState(): Promise<StorageSchema>;
  grantedGroups(): Promise<ReadonlySet<AccessGroupId>>;
  saveList(platform: FreeGame['platform'], result: ListResult): Promise<void>;
  recordLogin(platform: FreeGame['platform'], value: boolean | null): Promise<void>;
  recordHealth(platform: FreeGame['platform'], record: HealthRecord): Promise<void>;
  onClaimable(platform: FreeGame['platform'], games: FreeGame[], state: StorageSchema): Promise<void> | void;
  openFallbackTab(adapter: StoreAdapter): Promise<void> | void;
  log(level: 'info' | 'warn' | 'error', message: string, platform?: FreeGame['platform']): Promise<void> | void;
  onNewGames?(games: FreeGame[]): Promise<void> | void;
  setRunState?(state: RunState): void;
  finishRun(summary: RunSummary, opts: { offline: boolean }): Promise<void> | void;
  now(): number;
  fetch: typeof fetch;
}

export interface RunResult extends RunSummary {
  skippedBecauseRunning?: boolean;
  errorKinds: Record<string, string>;
  listedGames: FreeGame[];
}

let running = false;

export function isRunInProgress(): boolean {
  return running;
}

/** Test helper only. */
export function resetRunLock(): void {
  running = false;
}

/** One check run over all enabled and permission-granted stores. Never throws for one store. */
export async function runChecks(opts: RunOptions, deps: RunnerDeps): Promise<RunResult> {
  const at = deps.now();
  // Lock is taken BEFORE any await so two clicks cannot start two runs.
  if (running) {
    return {
      at,
      ok: 0,
      failed: 0,
      claimed: 0,
      message: 'A check is already running.',
      skippedBecauseRunning: true,
      errorKinds: {},
      listedGames: [],
    };
  }
  running = true;
  const errorKinds: Record<string, string> = {};
  const listedGames: FreeGame[] = [];
  let ok = 0;
  let failed = 0;
  let claimableCount = 0;
  let reachable = 0;
  let networkOnly = true;

  try {
    const state = await deps.getState();
    const granted = await deps.grantedGroups();
    const listOnly = opts.listOnly ?? state.settings.listOnly;
    const runnable = deps.adapters.filter((a) => isStoreRunnable(a, state.enabled, granted));

    deps.setRunState?.({
      running: true,
      startedAt: at,
      current: null,
      message: listOnly ? 'Checking stores' : 'Checking stores and claiming',
    });

    for (const adapter of runnable) {
      deps.setRunState?.({
        running: true,
        startedAt: at,
        current: adapter.id,
        message: `Checking ${adapter.displayName}`,
      });
      try {
        const result = await adapter.list({ now: at, fetch: deps.fetch });
        await deps.saveList(adapter.id, result);
        await deps.recordLogin(adapter.id, result.loginState);
        await deps.recordHealth(adapter.id, healthRecord('ok', 'Last check worked.', at));
        ok += 1;
        reachable += 1;
        listedGames.push(...result.current, ...result.upcoming);
        await deps.log('info', `${adapter.displayName}: ${result.current.length} free, ${result.upcoming.length} upcoming.`, adapter.id);

        if (!listOnly) {
          const freshState = await deps.getState();
          const { claimable } = filterClaimable(
            adapter.id,
            { ...freshState, games: { ...freshState.games, [adapter.id]: { current: result.current, upcoming: result.upcoming, fetchedAt: at } } },
            result.current,
            at,
          );
          if (claimable.length > 0) {
            claimableCount += claimable.length;
            await deps.onClaimable(adapter.id, claimable, freshState);
          }
        }
      } catch (err) {
        failed += 1;
        const kind = classifyError(err);
        errorKinds[adapter.id] = kind;
        if (kind !== 'network') networkOnly = false;
        await deps.recordHealth(adapter.id, healthRecord(statusFromError(err), describeError(err), at));
        await deps.log('warn', `${adapter.displayName}: ${describeError(err)}`, adapter.id);
        // Fallback tab helps when markup or a refusal blocks the background fetch, not when offline.
        if (kind !== 'network' && adapter.listFallbackUrl) {
          try {
            await deps.openFallbackTab(adapter);
          } catch {
            // Opening a tab can fail in tests or when the browser is busy; ignore.
          }
        }
      }
    }

    const newGames = listedGames.filter((g) => !state.seenGames.includes(`${g.platform}:${g.key}`));
    if (newGames.length > 0 && deps.onNewGames) {
      try {
        await deps.onNewGames(newGames);
      } catch {
        // Notification failures never fail a run.
      }
    }

    const runnableCount = runnable.length;
    const offline = runnableCount > 0 && reachable === 0 && failed > 0 && networkOnly;
    const message =
      runnableCount === 0
        ? 'No store is on with host access. Turn on a store in Settings.'
        : offline
          ? 'No store was reachable. Will try again later.'
          : listOnly
            ? `Checked ${ok} store${ok === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}.`
            : `Checked ${ok} store${ok === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}, ${claimableCount} claim${claimableCount === 1 ? '' : 's'} queued.`;

    const summary: RunSummary = { at: deps.now(), ok, failed, claimed: claimableCount, message };
    await deps.finishRun(summary, { offline });
    return { ...summary, errorKinds, listedGames };
  } catch (err) {
    const message = `Run failed: ${errorMessage(err)}`;
    const summary: RunSummary = { at: deps.now(), ok, failed, claimed: 0, message };
    try {
      await deps.finishRun(summary, { offline: false });
    } catch {
      // ignore
    }
    return { ...summary, errorKinds, listedGames };
  } finally {
    running = false;
    deps.setRunState?.({ running: false, startedAt: null, current: null, message: null });
  }
}

/** Apply a claim outcome to storage (used by the background when a tab reports). */
export function outcomeToLoginHint(outcome: ClaimOutcome): boolean | null {
  if (outcome.kind === 'signed-out') return false;
  if (outcome.kind === 'claimed' || outcome.kind === 'already-owned') return true;
  return null;
}
