import { safeRedeemNote } from './redeemNotes';
export { matchesStoreUrl } from './storeLinks';
import { matchesStoreUrl, redeemGroupFor, redemptionTarget } from './storeLinks';
import { itchVerificationActive } from '@/adapters/itch/verification';
import { ITCH_VERIFY_MESSAGE } from '@/adapters/itch/session';
import { StoreRefusedError } from './errors';
import { log } from './log';
import { isClaimed, isRegionUnavailable } from './attempts';
import { classifyGame, gameKey, offerUnavailable } from './gameView';
import { checkSkipRules } from './skipRules';
import { reviewFromHistory, type OfferReview } from './offerReview';

import { browser } from 'wxt/browser';
import { QueueCoordinator, canSkip, canSkipActive, emptyQueue, sameOrigin, sameTaskPage, type ActiveJob, type QueueJob, type QueueTarget, type JobResult, type QueueRecord } from './queueRecovery';
import type { RedemptionStore, StorageSchema } from './storage';
import { getState, getValue, setValue, updateValue } from './storage';
import { getAdapter } from './registry';
import { ACCESS_GROUP_ORIGINS } from './accessGroups';
import { hasPermissionForOrigins } from './runtimeScripts';
import { recordOwnership } from './ownership';
import type { FreeGame, PlatformId } from './types';

export const QUEUE_ALARM = 'lootclaimer-queue-wake';
export const QUEUE_POLL = 'lootclaimer-queue-reconcile';
const stageUrl = (attempt: string) => `${browser.runtime.getURL('/queue-stage.html')}#${attempt}`;
export function claimJob(game: FreeGame): QueueJob {
  const safeGame = { ...game };
  if (game.extra) {
    safeGame.extra = { ...game.extra };
    delete safeGame.extra.externalClaimLink;
  }
  return { id: `claim:${game.platform}:${game.key}`, kind: 'claim', platform: game.platform, title: game.title, game: safeGame };
}
export function redeemJob(id: string, title: string): QueueJob {
  return { id: `redeem:${id}`, kind: 'redeem', redemptionId: id, platform: 'primegaming', title };
}
// Check at enqueue and again at handoff. A saved code can outlive the
// settings that allowed its acquisition.
export function allowsAutomaticRedemption(store: RedemptionStore, {settings, enabled}: StorageSchema): boolean {
  const source = store === 'steam' ? 'indiegala' : 'primegaming';
  if (!settings.autoClaim || settings.listOnly || !enabled[source] || settings.storeAutoClaim[source] === false) return false;
  if (store === 'steam') return settings.extras.steamKeys === true;
  return store !== 'other' && settings.extras.primeTargets[store] === true;
}

function redeemPlatformFor(store: RedemptionStore): PlatformId | null {
  switch (store) {
    case 'steam': return 'steam';
    case 'gog': return 'gog';
    case 'epic': return 'epic';
    case 'amazon': return 'primegaming';
    default: return null;
  }
}

function sanitizeJob(job: QueueJob): QueueJob {
  if (job.kind !== 'claim' || !job.game.extra?.externalClaimLink) return job;
  const extra = { ...job.game.extra };
  delete extra.externalClaimLink;
  return { ...job, game: { ...job.game, extra } };
}

function sanitizeQueueRecord(record: QueueRecord): QueueRecord {
  return {
    ...record,
    waiting: Array.isArray(record.waiting) ? record.waiting.map(sanitizeJob) : record.waiting,
    active: record.active ? { ...record.active, job: sanitizeJob(record.active.job) } : record.active,
    history: Array.isArray(record.history)
      ? record.history.map(h => ({ ...h, job: sanitizeJob(h.job) }))
      : record.history,
  };
}

export async function queueTarget(job: QueueJob, handoff = false): Promise<QueueTarget> {
  if (job.kind === 'redeem') {
    const state = await getState();
    const item = state.pendingRedemptions.find(p => p.id === job.redemptionId);
    if (!item) return { blocked: 'Redemption record missing. Cancel this job.' };
    const store = item.store;
    if (job.automatic && !allowsAutomaticRedemption(store, state))
      return { blocked: 'Automatic redemption is off. Your code is saved. Cancel this task or review Settings.' };
    const mapped = redeemPlatformFor(store);
    if (mapped && state.loginState[mapped] === false)
      return { signedOut: true, blocked: job.automatic ? 'Signed out of redemption store. Sign in before the next check.' : 'Signed out of redemption store. Sign in on the store, then Resume.' };
    if (store === 'steam') return { url: redemptionTarget('steam')! };
    const group = redeemGroupFor(store);
    const url = redemptionTarget(store);
    if (!url || !group) return { blocked: 'This code must be redeemed manually.' };
    if (!(await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]))) return { blocked: 'Waiting for access. Allow access under Codes to redeem, then Resume.' };
    return { url }; // Codes are delivered by the assigned document handshake, never queue URLs.
  }
  const state = await getState();
  if (isClaimed(state.claimed, job.platform, job.game.key)) return { alreadyOwned: true };
  const { settings, enabled, games } = state;
  const extra = job.game.extra;
  const current = games[job.platform]?.current.find(g => g.key === job.game.key);
  if (extra?.wheel !== true) {
    if (!current || current.platform !== job.platform || current.url !== job.game.url ||
        offerUnavailable(current, Date.now()) || current.extra?.externalStore !== extra?.externalStore)
      return { blocked: 'This offer changed or is no longer eligible. Scan again before claiming.', skipAutomatic: true };
  }
  if (job.automatic) {
    if (!settings.autoClaim || settings.listOnly || !enabled[job.platform] || settings.storeAutoClaim[job.platform] === false)
      return { blocked: 'Automatic claims are off for this store.', skipAutomatic: true };
    if (extra?.wheel !== true) {
      if (!current || classifyGame(current, state, Date.now()).state !== 'claimable')
        return { blocked: 'This offer changed or is no longer eligible.', skipAutomatic: true };
      if (extra?.discounted && !(String(extra.channel).includes('PC') && settings.extras.epicSales) &&
          !(/Android|iOS/.test(String(extra.channel)) && settings.extras.epicMobile))
        return { blocked: 'This Epic discount category is off.', skipAutomatic: true };
    }
  } else if (extra?.wheel !== true && current) {
    if (isRegionUnavailable(state.unavailable, job.platform, job.game.key))
      return { blocked: 'This offer is unavailable in your region.' };
    if (checkSkipRules(current, {
      mature: settings.skipMature,
      skipSteamAI: settings.skipSteamAI,
      skipSteamTags: settings.skipSteamTags,
      steamReviewThreshold: settings.steamReviewThreshold,
    }).skip) return { blocked: 'This offer is excluded by your current Settings filters.' };
  }
  if (job.game.extra?.wheel === true) {
    if (!state.enabled.indiegala || !state.settings.autoClaim || state.settings.listOnly ||
      !state.settings.extras.indiegalaWheel || state.settings.storeAutoClaim.indiegala === false ||
      state.loginState.indiegala !== true) return {blocked: 'The daily wheel is off or sign-in is unconfirmed. Cancel this task or review Settings.'};
  }
  if (offerUnavailable(job.game, Date.now())) return { blocked: 'Offer unavailable or expired. Check for new offers.', skipAutomatic: true };
  if (state.loginState[job.platform] === false) return { signedOut: true, blocked: job.automatic ? 'Signed out. Sign in before the next check.' : 'Signed out. Open the store from Settings, sign in, then Resume.', skipAutomatic: true };
  const adapter = getAdapter(job.platform);
  if (!adapter) return { blocked: 'Unknown store. Cancel this job.' };
  const url = adapter.claimUrl?.(job.game) ?? job.game.url;
  if (!matchesStoreUrl(url, adapter.contentMatches)) return { blocked: 'Unexpected store URL. Cancel this job and check the listing.' };
  if (adapter.accessGroup && !(await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[adapter.accessGroup]))) return { blocked: 'Waiting for access. Allow the store in Settings, then Resume.', skipAutomatic: true };
  // Once the assigned page has loaded, the adapter itself pauses on a challenge.
  if (!handoff && job.platform === 'itch' && await itchVerificationActive(Date.now())) return { blocked: ITCH_VERIFY_MESSAGE };
  return { url };
}
export async function inspectTask(a: ActiveJob): Promise<'owned' | 'absent' | 'unknown'> {
  // Successful full enumeration proves absence; an API rejection proves nothing.
  const tabs = await browser.tabs.query({});
  const tab = tabs.find(t => t.id === a.tabId);
  if (!tab) return 'absent';
  const marker = stageUrl(a.attempt);
  if (tab.url === marker && (!tab.pendingUrl || tab.pendingUrl === marker)) return 'owned';
  if (a.phase === 'staged') return 'unknown';
  if (tab.pendingUrl === marker && (!tab.url || tab.url === 'about:blank')) return 'owned';
  if (!sameOrigin(tab.url, a.url) || (tab.pendingUrl && tab.pendingUrl !== tab.url)) return 'unknown';
  try {
    const proof = await browser.tabs.sendMessage(a.tabId!, { target: 'content', action: 'queueProbe' }, { frameId: 0 });
    return proof?.attempt === a.attempt &&
      typeof proof?.url === 'string' &&
      proof.url.split('#')[0] === tab.url?.split('#')[0]
      ? 'owned'
      : 'unknown';
  } catch { return 'unknown'; }
}
async function applyResult(job: QueueJob, result: JobResult): Promise<void> {
  if (job.kind === 'redeem') {
    await updateValue('pendingRedemptions', items => result === 'claimed' || result === 'already-owned'
      ? items.filter(p => p.id !== job.redemptionId)
      : items.map(p => p.id === job.redemptionId
        ? { ...p, note: safeRedeemNote(p.note) ?? `Result ${result}. Check the store before retrying.` }
        : p));
    await log(
      result === 'claimed' || result === 'already-owned' ? 'info' : 'warn',
      `${job.title} · Code redemption ${result === 'claimed' ? 'confirmed' : result === 'already-owned' ? 'already owned' : result}.`,
      job.platform,
    );
    return;
  }
  if (result !== 'claimed' && result !== 'already-owned') return;
  await recordOwnership([job.game], result);
}
export function queueProgress(r: QueueRecord, fault?: string) {
  const reviews: Record<string, OfferReview> = {};
  for (const entry of r.history) {
    const review = reviewFromHistory(entry);
    if (review && entry.job.kind === 'claim') reviews[gameKey(entry.job.game)] = review;
  }
  const first = r.waiting[0];
  const skipToken = r.active
    ? canSkipActive(r.active) ? r.active.attempt : undefined
    : first && canSkip(first) ? first.queueId : undefined;
  return {
    reviews,
    certificationPending: r.active?.phase === 'human' && r.active.certificationPending === true,
    showTaskToken: r.paused && r.active?.tabId != null ? r.active.attempt : undefined,
    active: !!r.active || r.waiting.length > 0 || !!fault,
    current: r.active?.job.title ?? r.waiting[0]?.title ?? null,
    currentPlatform: r.active?.job.platform ?? r.waiting[0]?.platform ?? null,
    skipToken: fault ? undefined : skipToken, skipInFlight: !!r.active?.issued, skippedCount: r.skippedIds?.length ?? 0,
    queued: (r.active ? r.waiting : r.waiting.slice(1)).map(j => ({
      platform: j.platform, title: j.title, skipToken: !fault && canSkip(j) ? j.queueId : undefined,
    })),
    pending: r.waiting.length + (r.active ? 1 : 0), total: r.total, done: r.done,
    lastTotal: r.active || r.waiting.length ? 0 : r.done,
    finishedAt: r.active || r.waiting.length ? null : r.history[0]?.at ?? null,
    paused: r.paused || !!fault, reason: fault ?? r.reason,
    retryAt: r.retryAt, phase: r.active?.phase ?? 'queued',
    results: r.history.slice(0, 10).map(h => ({ id: h.job.id, title: h.job.title, result: h.result, skipped: h.skipped, detail: h.detail })),
  };
}
let wakeTimer: ReturnType<typeof setTimeout> | undefined;
export const coordinator = new QueueCoordinator({
  load: async () => {
    const saved = await browser.storage.local.get(['durableQueue', 'claimState']);
    if (saved.durableQueue) return sanitizeQueueRecord(saved.durableQueue as QueueRecord);
    const record = emptyQueue();
    if ((saved.claimState as { active?: boolean } | undefined)?.active) {
      record.paused = true;
      record.reason = 'Previous-version task state detected. Close old claim tabs and check the store library before Resume.';
    }
    return record;
  },
  save: async durableQueue => { await browser.storage.local.set({ durableQueue }); },
  now: Date.now, id: () => crypto.randomUUID(), random: Math.random,
  stage: async attempt => {
    const tab = await browser.tabs.create({ url: stageUrl(attempt), active: false });
    if (tab.id == null) throw new Error('Tab creation did not return an ID');
    return tab.id;
  },
  findStage: async attempt => (await browser.tabs.query({})).filter(t => t.url === stageUrl(attempt) || t.pendingUrl === stageUrl(attempt)).map(t => t.id!).filter(id => id != null),
  target: queueTarget,
  navigate: async (id, url) => { await browser.tabs.update(id, { url }); },
  inspect: inspectTask,
  showTask: async (id, expected, attempt) => {
    try {
      const tab = await browser.tabs.get(id);
      if (tab.url !== stageUrl(attempt) && !sameTaskPage(expected, tab.url)) return false;
      if (tab.pendingUrl && tab.pendingUrl !== tab.url) return false;
      const shown = await browser.tabs.update(id, { active: true });
      if (shown?.windowId != null) await browser.windows.update(shown.windowId, { focused: true });
      return true;
    } catch { return false; }
  },
  remove: id => browser.tabs.remove(id),
  focus: async id => { const tab = await browser.tabs.update(id, { active: true }); if (tab?.windowId != null) await browser.windows.update(tab.windowId, { focused: true }); },
  wake: async (at, alarmAt) => {
    if (alarmAt !== 0) {
      try { await browser.alarms.create(QUEUE_ALARM, { when: alarmAt ?? at }); }
      catch { /* Keep setTimeout and the 1-min QUEUE_POLL heartbeat as fallback. */ }
    }
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(() => { void coordinator.tick().catch(() => {}); }, Math.max(0, Math.min(at - Date.now(), 2_147_000_000)));
  },
  changed: async (r, fault) => { await setValue('claimState', queueProgress(r, fault)); },
  apply: applyResult,
});

/** A global conservative throttle also covers background listing requests. */
export const queueFetch: typeof fetch = async (input, init) => {
  const { rateLimitUntil, failures, retryAt } = coordinator.snapshot();
  if ((rateLimitUntil ?? (failures ? retryAt : 0)) > Date.now()) {
    throw new StoreRefusedError('Store requests paused until the persisted retry deadline.', 429);
  }
  // Bound both the connection and body read. Preserve shorter adapter timeouts.
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const timeout = AbortSignal.timeout(20_000);
  const response = await fetch(input, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  const retryAfter = response.headers.get('Retry-After') ?? undefined;
  if (response.status === 429 || (response.status === 503 && retryAfter)) {
    try { await coordinator.rateLimit(retryAfter); } catch { /* Do not mask HTTP 429/503 with a storage fault. */ }
  } else if (response.ok && failures > 0 && (rateLimitUntil ?? 0) <= Date.now()) {
    void coordinator.resetRateLimitFailures().catch(() => {});
  }
  return response;
};
