import { offerReview } from './offerReview';
import { storeReportsOwnership } from './ownership';
import { offerUnavailable } from './gameView';
import type { StoreAdapter } from './adapter.ts';
import { isAttemptDue, isClaimed, isRegionUnavailable } from './attempts.ts';
import { isStoreRunnable } from './permissions.ts';
import { checkSkipRules } from './skipRules.ts';
import type { AccessGroupId, ClaimOutcome, FreeGame, ListResult } from './types.ts';
import type { HealthRecord, RunState, RunSummary, StorageSchema, StoreCheckResult, StoreCheckStatus } from './storage.ts';
import { StoreTabNeededError, classifyError, errorMessage } from './errors.ts';
import { describeError, healthRecord, statusFromError } from './health.ts';

function listingHealth(result: ListResult, signedOut: boolean, at: number): HealthRecord {
  if (signedOut) return healthRecord('auth', 'Sign in to this store before claiming.', at);
  if (result.warnings?.length) return healthRecord('unknown', result.warnings.join(' '), at);
  if (result.manualOffers) return {
    ...healthRecord('ok', 'Offers synced from the open Luna tab. Check eligibility and claim on Luna.', at),
    manualOffers: true,
  };
  return healthRecord('ok', 'Last check worked.', at);
}

export interface RunOptions {
  force?: boolean;
  listOnly?: boolean;
  /** Automatic run (alarm). Manual runs cancel the first-install grace. */
  automatic?: boolean;
}

export interface SkippedGame {
  game: FreeGame;
  reason: 'claimed' | 'attempted' | 'unavailable' | 'mature' | 'review' | 'tag' | 'disclosed' | 'unchecked' | 'eligibility';
}

export interface FilterResult {
  claimable: FreeGame[];
  skipped: SkippedGame[];
}

/** Pure filter: claimed, already attempted today, region-blocked, and user skip rules. */
export function filterClaimable(
  platform: FreeGame['platform'],
  state: Pick<StorageSchema, 'claimed' | 'attempts' | 'unavailable' | 'settings' | 'games'> & Partial<Pick<StorageSchema, 'claimState'>>,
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
    if (offerUnavailable(game, now) || offerReview(game, state.claimState?.reviews, now)) {
      skipped.push({ game, reason: storeReportsOwnership(game) ? 'claimed' : 'eligibility' });
      continue;
    }
    const lastAttempt = state.attempts[platform]?.[game.key] ?? null;
    if (!isAttemptDue(lastAttempt, game, now)) {
      skipped.push({ game, reason: 'attempted' });
      continue;
    }
    const decision = checkSkipRules(game, {
      mature: state.settings.skipMature, skipSteamAI:state.settings.skipSteamAI, skipSteamTags:state.settings.skipSteamTags,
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
  onRequestOk?(): Promise<void> | void;
  onClaimable(platform: FreeGame['platform'], games: FreeGame[], state: StorageSchema): Promise<number | void> | number | void;
  openFallbackTab(adapter: StoreAdapter): Promise<void> | void;
  log(level: 'info' | 'warn' | 'error', message: string, platform?: FreeGame['platform']): Promise<void> | void;
  onNewGames?(games: FreeGame[]): Promise<void> | void;
  setRunState?(state: RunState): Promise<void> | void;
  finishRun(summary: RunSummary, opts: { offline: boolean; completed?: boolean }): Promise<void> | void;
  now(): number;
  fetch: typeof fetch;
  openBrowseCards?: import('./types').AdapterCtx['openBrowseCards'];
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
  cancelRequested = false;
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
    const listOnly = opts.listOnly || state.settings.listOnly || (opts.automatic && !state.settings.autoClaim);
    const runnable = deps.adapters.filter((a) => isStoreRunnable(a, state.enabled, granted));

    await deps.setRunState?.({
      running: true,
      startedAt: at,
      current: null,
      message: listOnly ? 'Checking stores' : 'Checking stores and claiming',
    });

    for (const adapter of runnable) {
      if (cancelRequested) break;
      await deps.setRunState?.({
        running: true,
        startedAt: at,
        current: adapter.id,
        message: `Checking ${adapter.displayName}`,
      });
      try {
        const result = await adapter.list({ now: at, fetch: deps.fetch, openBrowseCards: deps.openBrowseCards, extras: state.settings.extras, skipSteamAI:state.settings.skipSteamAI, steamReviewThreshold: state.settings.steamReviewThreshold });
        if (cancelRequested) break;
        await deps.saveList(adapter.id, result);
        for (const warning of result.warnings ?? []) await deps.log('warn', warning, adapter.id);
        await deps.recordLogin(adapter.id, result.loginState);
        // A live store tab can override an anonymous listing response in Firefox.
        const signedOut = adapter.claimMode !== 'manual' && (await deps.getState()).loginState[adapter.id] === false;
        await deps.recordHealth(adapter.id, listingHealth(result, signedOut, at));
        ok += 1;
        reachable += 1;
        await deps.onRequestOk?.();
        listedGames.push(...result.current, ...result.upcoming);
        await deps.log('info', `${adapter.displayName}: ${result.current.length} free, ${result.upcoming.length} upcoming.`, adapter.id);

        if (!listOnly && !cancelRequested && !signedOut) {
          const freshState = await deps.getState();
          if (cancelRequested || freshState.loginState[adapter.id] === false || freshState.settings.listOnly || !freshState.enabled[adapter.id] ||
              (opts.automatic && (!freshState.settings.autoClaim || freshState.settings.storeAutoClaim[adapter.id] === false))) continue;
          const { claimable } = filterClaimable(
            adapter.id,
            { ...freshState, games: { ...freshState.games, [adapter.id]: { current: result.current, upcoming: result.upcoming, fetchedAt: at } } },
            result.current,
            at,
          );
          if (claimable.length > 0) {
            const accepted = await deps.onClaimable(adapter.id, claimable, freshState);
            claimableCount += accepted ?? claimable.length;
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

    const newGames = listedGames.filter((g) => !offerReview(g, state.claimState?.reviews, at) && !storeReportsOwnership(g) && !isClaimed(state.claimed, g.platform, g.key) && !state.seenGames.includes(`${g.platform}:${g.key}`));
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
      cancelRequested ? 'Check cancelled.' : runnableCount === 0
        ? 'No store is on with host access. Turn on a store in Settings.'
        : offline
          ? 'No store was reachable. Will try again later.'
          : listOnly
            ? `Checked ${ok} store${ok === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}.`
            : `Checked ${ok} store${ok === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}, ${claimableCount} claim${claimableCount === 1 ? '' : 's'} queued.`;

    const summary: RunSummary = { at: deps.now(), ok, failed, claimed: claimableCount, message };
    await deps.finishRun(summary, { offline, completed: !cancelRequested && reachable > 0 });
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
    cancelRequested = false;
    await deps.setRunState?.({ running: false, startedAt: null, current: null, message: null });
  }
}

/** Apply a claim outcome to storage (used by the background when a tab reports). */
export function outcomeToLoginHint(outcome: ClaimOutcome): boolean | null {
  if (outcome.kind === 'signed-out') return false;
  if (outcome.kind === 'claimed' || outcome.kind === 'already-owned') return true;
  return null;
}

/** Minimum time between two manual full scans. */
export const CHECK_COOLDOWN_MS = 30_000;
/** Lists older than this are marked stale in the popup. */
export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function isListStale(fetchedAt: number | null | undefined, now: number): boolean {
  return fetchedAt == null || now - fetchedAt > STALE_AFTER_MS;
}

export function isCheckCoolingDown(lastCheckAt: number | null, now: number): boolean {
  return lastCheckAt != null && now - lastCheckAt < CHECK_COOLDOWN_MS;
}

let cancelRequested = false;

/** Ask the running full scan to stop after the current store. */
export function cancelRun(): void {
  cancelRequested = true;
}

export interface CheckAllDeps {
  adapters: StoreAdapter[];
  getState(): Promise<StorageSchema>;
  grantedGroups(): Promise<ReadonlySet<AccessGroupId>>;
  saveList(platform: FreeGame['platform'], result: ListResult): Promise<void>;
  recordLogin(platform: FreeGame['platform'], value: boolean | null): Promise<void>;
  recordHealth(platform: FreeGame['platform'], record: HealthRecord): Promise<void>;
  onRequestOk?(): Promise<void> | void;
  /** Enqueue claims for one store (only called when the user allowed automatic claiming there). */
  onClaimable(platform: FreeGame['platform'], games: FreeGame[], state: StorageSchema): Promise<number | void> | number | void;
  log(level: 'info' | 'warn' | 'error', message: string, platform?: FreeGame['platform']): Promise<void> | void;
  setRunState?(state: RunState): Promise<void> | void;
  finishCheck(result: CheckAllResult): Promise<void> | void;
  notify?(summary: string): Promise<void> | void;
  now(): number;
  fetch: typeof fetch;
  openBrowseCards?: import('./types').AdapterCtx['openBrowseCards'];
  sleep?(ms: number): Promise<void>;
  /** Host used to serialize stores on the same host. */
  hostOf?(adapter: StoreAdapter): string;
  concurrency?: number;
}

export interface CheckAllResult {
  at: number;
  found: number;
  claimed: number;
  results: Record<string, StoreCheckResult>;
  message: string;
  needsSignIn: FreeGame['platform'][];
  listedGames: FreeGame[];
  cancelled?: boolean;
  cooldown?: boolean;
  attachedToRun?: boolean;
}

function defaultHostOf(adapter: StoreAdapter): string {
  const raw = adapter.contentMatches[0] ?? adapter.listFallbackUrl ?? `https://${adapter.id}.example`;
  try {
    return new URL(raw.replace('*.', '')).hostname;
  } catch {
    return adapter.id;
  }
}

/**
 * Real "Check now": scan EVERY store in the registry (read-only listing), then claim
 * according to the user's mode. Auto-claim ON and list-only OFF: claim only for stores
 * whose "Claim automatically" toggle is ON (and that are enabled). Otherwise claim nothing.
 * Shares the single run lock with scheduled runs. Concurrency 3 across hosts, sequential on one host.
 */
export async function checkAll(deps: CheckAllDeps): Promise<CheckAllResult> {
  const at = deps.now();
  const empty = { at, found: 0, claimed: 0, results: {}, message: '', needsSignIn: [], listedGames: [] };
  if (running) {
    return { ...empty, attachedToRun: true, message: 'A check is already running.' };
  }
  running = true;
  cancelRequested = false;
  let state: StorageSchema;
  let granted: ReadonlySet<AccessGroupId>;
  try {
    state = await deps.getState();
    if (isCheckCoolingDown(state.lastCheckAt, at)) {
      running = false;
      return { ...empty, cooldown: true, message: 'Checked just now. Try again in a moment.' };
    }
    granted = await deps.grantedGroups();
  } catch (error) {
    running = false;
    cancelRequested = false;
    throw error;
  }
  const autoMode = state.settings.autoClaim && !state.settings.listOnly;
  const concurrency = Math.max(1, deps.concurrency ?? 3);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const hostOf = deps.hostOf ?? defaultHostOf;
  const results: Record<string, StoreCheckResult> = {};
  const listedGames: FreeGame[] = [];
  let found = 0;
  let claimed = 0;
  let done = 0;
  let cancelled = false;

  const setState = async (extra?: Partial<RunState>) => {
    await deps.setRunState?.({
      running: true,
      startedAt: at,
      current: null,
      message: null,
      total: deps.adapters.length,
      done,
      results: { ...results },
      ...extra,
    });
  };

  const processOne = async (adapter: StoreAdapter): Promise<void> => {
    if (cancelRequested) {
      cancelled = true;
      return;
    }
    if (adapter.accessGroup && !granted.has(adapter.accessGroup)) {
      results[adapter.id] = { status: 'access-needed', free: 0, at: deps.now() };
      await deps.log('warn', `${adapter.displayName}: access needed. Grant it in Settings or with the Grant button.`, adapter.id);
      return;
    }
    await setState({ current: adapter.id, message: `Checking ${adapter.displayName}` });
    try {
      const res = await adapter.list({ now: at, fetch: deps.fetch, openBrowseCards: deps.openBrowseCards, extras: state.settings.extras, skipSteamAI:state.settings.skipSteamAI, steamReviewThreshold: state.settings.steamReviewThreshold });
      if (cancelRequested) {
        cancelled = true;
        return;
      }
      await deps.saveList(adapter.id, res);
      for (const warning of res.warnings ?? []) await deps.log('warn', warning, adapter.id);
      await deps.recordLogin(adapter.id, res.loginState);
      const freeCount = res.current.length;
      listedGames.push(...res.current, ...res.upcoming);
      found += freeCount;
      const login = adapter.claimMode === 'manual' ? null : (await deps.getState()).loginState[adapter.id] ?? res.loginState;
      let status: StoreCheckStatus;
      if (freeCount > 0) status = 'ok';
      else if (login === false) status = 'signed-out';
      else if (adapter.id === 'primegaming' && res.noPrimeMembership === true) status = 'prime-no-membership';
      else status = 'none';
      results[adapter.id] = {
        status,
        free: freeCount,
        at: deps.now(),
        ...(res.manualOffers ? { manualOffers: true } : {}),
      };
      await deps.onRequestOk?.();
      await deps.recordHealth(adapter.id, listingHealth(res, login === false, at));
      await deps.log('info', `${adapter.displayName}: ${freeCount} free, ${res.upcoming.length} upcoming.`, adapter.id);
      if (autoMode && login !== false && freeCount > 0) {
        const fresh = await deps.getState();
        if (!fresh.settings.autoClaim || fresh.settings.listOnly || !fresh.enabled[adapter.id] || fresh.settings.storeAutoClaim[adapter.id] === false) {
          return;
        }
        const { claimable } = filterClaimable(
          adapter.id,
          { ...fresh, games: { ...fresh.games, [adapter.id]: { current: res.current, upcoming: res.upcoming, fetchedAt: at } } },
          res.current,
          at,
        );
        if (claimable.length > 0) {
          const accepted = await deps.onClaimable(adapter.id, claimable, fresh);
          claimed += accepted ?? claimable.length;
        }
      }
    } catch (err) {
      if (cancelRequested) {
        cancelled = true;
        return;
      }
      if (adapter.id === 'primegaming' && !(err instanceof StoreTabNeededError) && classifyError(err) === 'changed') {
        await deps.recordLogin(adapter.id, null);
      }
      const hs = statusFromError(err);
      const status: StoreCheckStatus =
        hs === 'tab-needed' ? 'tab-needed' : hs === 'network' ? 'network-error' : hs === 'auth' ? 'signed-out' : hs === 'refused' ? 'refused' : 'store-changed';
      results[adapter.id] = { status, free: 0, at: deps.now(), message: describeError(err) };
      await deps.recordHealth(adapter.id, healthRecord(hs, describeError(err), at));
      await deps.log('warn', `${adapter.displayName}: ${describeError(err)}`, adapter.id);
    }
  };

  try {
    await setState();
    const queue = [...deps.adapters];
    const busyHosts = new Set<string>();
    const worker = async (): Promise<void> => {
      while (!cancelRequested && !cancelled) {
        const idx = queue.findIndex((a) => !busyHosts.has(hostOf(a)));
        if (idx === -1) {
          if (queue.length === 0) return;
          await sleep(10);
          continue;
        }
        const adapter = queue.splice(idx, 1)[0]!;
        const host = hostOf(adapter);
        busyHosts.add(host);
        try {
          await processOne(adapter);
        } finally {
          busyHosts.delete(host);
          done += 1;
          await setState({ current: null, message: `Checked ${done} of ${deps.adapters.length}` });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, deps.adapters.length) }, () => worker()));
  } finally {
    cancelled = cancelled || cancelRequested;
    const needsSignIn = deps.adapters.filter((a) => results[a.id]?.status === 'signed-out').map((a) => a.id);
    const signInNames = needsSignIn.map((id) => deps.adapters.find((a) => a.id === id)?.displayName ?? id);
    let message: string;
    if (cancelled) message = 'Check cancelled.';
    else if (found === 0) {
      const attention = Object.values(results).filter(r => r.status !== 'ok' && r.status !== 'none' && r.status !== 'prime-no-membership').length;
      message = attention > 0
        ? `No free games found in completed checks. ${attention} store${attention === 1 ? ' needs' : 's need'} attention.`
        : 'No free games right now.';
    }
    else {
      const parts = [`Found ${found} free game${found === 1 ? '' : 's'}.`];
      if (claimed > 0) parts.push(`Queued ${claimed} to claim.`);
      if (signInNames.length > 0) parts.push(`${signInNames.length} needs you to sign in to ${signInNames.join(', ')}.`);
      message = parts.join(' ');
    }
    const result: CheckAllResult = { at: deps.now(), found, claimed, results, message, needsSignIn, listedGames, cancelled };
    try {
      await deps.finishCheck(result);
      if (!cancelled) {
        try { await deps.notify?.(message); } catch { /* Optional notifications cannot invalidate a scan. */ }
      }
    } finally {
      running = false;
      cancelRequested = false;
      await deps.setRunState?.({ running: false, startedAt: null, current: null, message: null });
    }
    return result;
  }
}
