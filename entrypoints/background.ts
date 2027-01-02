import { safeRedeemNote } from '@/core/redeemNotes';
import { EXPIRY_ALARM, syncExpiry } from '@/core/expiry';
import { openBrowseCards } from '@/adapters/epic/browseTab';
import { dailyWheel } from '@/adapters/indiegala/wheel';
import { redeemGroupFor, redemptionTarget, isDefaultContextTab } from '@/core/storeLinks';
import { recordOwnership, storeReportsOwnership } from '@/core/ownership';
import { refreshStoreLogin, sessionStores } from '@/core/loginRefresh';
import { browser } from 'wxt/browser';
import { claimPrerequisites } from '@/core/prerequisites';
import { allowsAutomaticRedemption, coordinator, queueFetch, claimJob, redeemJob, matchesStoreUrl, QUEUE_ALARM, QUEUE_POLL } from '@/core/queueBrowser';
import type { QueueJob } from '@/core/queueRecovery';
import { PRODUCT_VERSION } from '@/config/brand.ts';
import { ADAPTERS, getAdapter } from '@/core/registry.ts';
import {
  ALARM_FIRST_GRACE,
  ALARM_OFFLINE_RETRY,
  ALARM_PERIODIC,
} from '@/core/constants.ts';
import {
  getState,
  getValue,
  migrateState,
  runMigrations,
  SCHEMA_VERSION,
  updateValue,
  setValue,
  type PendingRedemption,
  type RedemptionStore,
  type RunSummary,
  type Settings,
  type StorageSchema,
  type StoreCheckResult,
} from '@/core/storage.ts';
import { recordLoginState } from '@/core/loginState.ts';
import { recordHealth } from '@/core/health.ts';
import { log } from '@/core/log.ts';
import { cancelRun, checkAll, isRunInProgress, runChecks, type RunnerDeps, type RunOptions } from '@/core/runner.ts';
import { grantedGroups, completePendingPermission } from '@/core/permissions.ts';
import { syncRuntimeContentScripts, hasPermissionForOrigins } from '@/core/runtimeScripts.ts';
import { ACCESS_GROUP_ORIGINS } from '@/core/accessGroups.ts';
import { notifyNewGames, hasNotificationPermission } from '@/core/notify.ts';
import { classifyGame, unclaimedCount } from '@/core/gameView.ts';
import { addPending, buildPending, removePending } from '@/core/pendingRedemptions.ts';
import {
  EPIC_RELEASE_ALARM, syncEpicRelease, isScheduledRunDue,
  cancelFirstGrace,
  clearOfflineRetry,
  initializeAlarms,
  isGraceOver,
  scheduleOfflineRetry,
} from '@/core/scheduler.ts';
import {
  isAppMessage,
  type AppMessage,
  type ClaimReport,
  type ClaimTabAssignment,
} from '@/core/messaging.ts';
import type { FreeGame, PlatformId } from '@/core/types.ts';

interface SenderInfo {
  id?: string;
  url?: string;
  frameId?: number;
  documentId?: string;
  tab?: { id?: number; windowId?: number; active?: boolean; incognito?: boolean; cookieStoreId?: string };
}

async function updateBadge(): Promise<void> {
  try {
    const state = await getState();
    const count = unclaimedCount(state);
    const action = (browser as unknown as {
      action?: { setBadgeText(t: { text: string }): Promise<void>; setBadgeBackgroundColor(c: { color: string }): Promise<void> };
      browserAction?: { setBadgeText(t: { text: string }): Promise<void>; setBadgeBackgroundColor(c: { color: string }): Promise<void> };
    });
    const api = action.action ?? action.browserAction;
    if (!api) return;
    await api.setBadgeText({ text: count > 0 ? String(count) : '' });
    await api.setBadgeBackgroundColor({ color: '#2f6df6' });
  } catch {
    // Badge is cosmetic.
  }
}

async function enqueueClaims(platform: PlatformId, games: FreeGame[], automatic = false): Promise<number> {
  return coordinator.enqueue(games.filter(g => g.platform === platform).map(game => ({...claimJob(game), automatic})));
}

// ---------- redeem tabs ----------

async function openRedeemTab(item: PendingRedemption, explicitRetry = false): Promise<boolean> {
  // Older versions used the literal code as an ID. Replace it before queue persistence.
  if (item.id.includes(':')) {
    const oldId = item.id;
    item = { ...item, id: crypto.randomUUID() };
    await updateValue('pendingRedemptions', current => current.map(p => p.id === oldId ? item : p));
  }
  return (await coordinator.enqueue([{...redeemJob(item.id, item.title),platform:item.store==='steam'?'steam':'primegaming',automatic:!explicitRetry}], explicitRetry)) > 0;
}

async function startRedeemForPending(item: PendingRedemption, state: StorageSchema): Promise<void> {
  if (!allowsAutomaticRedemption(item.store, state)) return;
  if (item.store === 'steam') {
    await openRedeemTab(item);
    return;
  }
  const group = redeemGroupFor(item.store);
  if (!group) return;
  const granted = await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]);
  if (!granted) return;
  await openRedeemTab(item);
}

const saveListing: RunnerDeps['saveList'] = async (platform, list) => {
  await recordOwnership(list.current.filter(g => g.platform === platform && storeReportsOwnership(g)), 'already-owned');
  await updateValue('games', games => ({
    ...games, [platform]: { current: list.current, upcoming: list.upcoming, fetchedAt: Date.now() },
  }));
};

async function assertRedeemPermission(store: RedemptionStore): Promise<void> {
  if (store === 'steam') return;
  const group = redeemGroupFor(store);
  if (!group) throw new Error('Redeem this code manually on the store website.');
  if (!(await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]))) {
    throw new Error('Allow this redemption store before retrying.');
  }
}

function mergeSettingsPatch(current: Settings, input: unknown): Settings {
  if (!input || typeof input !== 'object') throw new Error('No settings received.');
  const payload = input as { patch?: Partial<Settings> } & Partial<Settings>;
  const patch = payload.patch && typeof payload.patch === 'object' ? payload.patch : null;
  const raw = patch
    ? {
        ...current,
        ...patch,
        ...(patch.storeAutoClaim ? { storeAutoClaim: { ...current.storeAutoClaim, ...patch.storeAutoClaim } } : {}),
        ...(patch.extras
          ? {
              extras: {
                ...current.extras,
                ...patch.extras,
                ...(patch.extras.primeTargets
                  ? { primeTargets: { ...current.extras.primeTargets, ...patch.extras.primeTargets } }
                  : {}),
              },
            }
          : {}),
      }
    : input;
  return migrateState({ schemaVersion: SCHEMA_VERSION, settings: raw }).settings;
}

// ---------- run ----------

async function startRun(opts: RunOptions & { onlyPlatform?: PlatformId }): Promise<RunSummary | null> {
  if (!opts.automatic && !opts.listOnly) await cancelFirstGrace();
  const adapters = opts.onlyPlatform ? ADAPTERS.filter((a) => a.id === opts.onlyPlatform) : ADAPTERS;
  const listSummary = new Map<PlatformId, { free: number; manualOffers?: boolean; noPrimeMembership?: boolean }>();
  const deps: RunnerDeps = {
    adapters,
    getState,
    grantedGroups,
    saveList: async (platform, result) => {
      await saveListing(platform, result);
      listSummary.set(platform, {
        free: result.current.length,
        ...(result.manualOffers ? { manualOffers: true } : {}),
        ...(result.noPrimeMembership ? { noPrimeMembership: true } : {}),
      });
    },
    recordLogin: async (platform, value) => {
      if (sessionStores.has(platform) || value === false || (await getValue('loginState'))[platform] === false) {
        await refreshStoreLogin(platform, value).catch(() => {});
      } else if (value === true || value === false) await recordLoginState(platform, value);
    },
    recordHealth: async (platform, record) => {
      await recordHealth(platform, record);
      if (!opts.onlyPlatform) return;
      const listed = listSummary.get(platform);
      const entry: StoreCheckResult = listed
        ? {
            status:
              listed.free > 0
                ? 'ok'
                : record.status === 'auth'
                  ? 'signed-out'
                  : platform === 'primegaming' && listed.noPrimeMembership === true
                    ? 'prime-no-membership'
                    : 'none',
            free: listed.free,
            at: record.at,
            ...(listed.manualOffers ? { manualOffers: true } : {}),
          }
        : {
            status:
              record.status === 'tab-needed'
                ? 'tab-needed'
                : record.status === 'network'
                  ? 'network-error'
                  : record.status === 'auth'
                    ? 'signed-out'
                    : record.status === 'refused'
                      ? 'refused'
                      : 'store-changed',
            free: 0,
            at: record.at,
            message: record.message,
          };
      await updateValue('lastCheckResults', current => ({ ...current, [platform]: entry }));
    },
    onRequestOk: () => void coordinator.resetRateLimitFailures().catch(() => {}),
    onClaimable: (platform,games) => enqueueClaims(platform,games,opts.automatic === true),
    openFallbackTab: async (adapter) => {
      await log('warn', `${adapter.displayName}: listing needs attention. Open the store yourself to sign in.`, adapter.id);
    },
    log,
    onNewGames: async (games) => {
      const settings = await getValue('settings');
      await notifyNewGames(games, {
        notifyEnabled: settings.notifyNewGames,
        hasPermission: hasNotificationPermission,
        createNotification: async (id, options) => {
          await browser.notifications.create(id, options);
        },
      });
    },
    setRunState: runState => setValue('runState', runState),
    finishRun: async (summary, { offline, completed }) => {
      if (!opts.onlyPlatform) {
        await setValue('lastRun', summary);
        if (opts.automatic && completed && !(opts.listOnly && (await getValue('gracePending'))))
          await setValue('lastScheduledAt', summary.at);
      }
      if (offline) await scheduleOfflineRetry(30);
      else if (opts.automatic && !opts.onlyPlatform && completed) await clearOfflineRetry();
      await log(offline ? 'warn' : 'info', summary.message);
      await updateBadge();
    },
    now: () => Date.now(),
    fetch: queueFetch,
    openBrowseCards,
  };

  try {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { onlyPlatform: _ignored, ...runOpts } = opts;
    const result = await runChecks(runOpts, deps);
    if (result.skippedBecauseRunning) return null;
    return result;
  } finally {
    await updateBadge();
  }
}

// ---------- real "Check now" across every store ----------

async function startCheckAll(): Promise<{ started: boolean; attached?: boolean; cooldown?: boolean; message?: string }> {
  if (isRunInProgress()) return { started: false, attached: true, message: 'A check is already running.' };
  const result = await checkAll({
    adapters: ADAPTERS,
    getState: async () => { const state = await getState(); return { ...state, settings: { ...state.settings, autoClaim: false } }; },
    grantedGroups,
    saveList: saveListing,
    recordLogin: async (platform, value) => {
      if (sessionStores.has(platform) || value === false || (await getValue('loginState'))[platform] === false) {
        await refreshStoreLogin(platform, value).catch(() => {});
      } else if (value === true || value === false) await recordLoginState(platform, value);
    },
    recordHealth,
    onRequestOk: () => void coordinator.resetRateLimitFailures().catch(() => {}),
    onClaimable: (platform,games) => enqueueClaims(platform,games,true),
    log,
    setRunState: runState => setValue('runState', runState),
    finishCheck: async (r) => {
      if (!r.cancelled) await setValue('lastCheckAt', r.at);
      await setValue('lastCheckResults', r.results);
      await setValue('lastCheckSummary', r.message);
      const isOkStatus = (s: StoreCheckResult['status']) => s === 'ok' || s === 'none' || s === 'prime-no-membership';
      const okCount = Object.values(r.results).filter((x) => isOkStatus(x.status)).length;
      const failedCount = Object.values(r.results).filter((x) => !isOkStatus(x.status)).length;
      await setValue('lastRun', { at: r.at, ok: okCount, failed: failedCount, claimed: r.claimed, message: r.message });
      await log(r.cancelled ? 'warn' : 'info', r.message);
      await updateBadge();
    },
    notify: async (summary) => {
      const settings = await getValue('settings');
      if (!settings.notifyNewGames) return;
      if (!(await hasNotificationPermission())) return;
      await browser.notifications.create(`lootclaimer-check-${Date.now()}`, {
        type: 'basic',
        iconUrl: browser.runtime.getURL('/icon/128.png'),
        title: PRODUCT_VERSION ? `LootClaimer ${PRODUCT_VERSION}` : 'LootClaimer',
        message: summary,
      });
    },
    now: () => Date.now(),
    fetch: queueFetch,
    openBrowseCards,
  });
  if (result.attachedToRun) return { started: false, attached: true, message: result.message };
  if (result.cooldown) return { started: false, cooldown: true, message: result.message };
  return { started: true, message: result.message };
}

async function scheduledRun(onlyPlatform?: PlatformId) {
  const settings = await getValue('settings');
  const installedAt = await getValue('installedAt');
  const gracePending = await getValue('gracePending');
  const graceOver = isGraceOver(installedAt, Date.now(), gracePending);
  if (gracePending && graceOver) await cancelFirstGrace();
  const allowClaims = settings.autoClaim && graceOver;
  const result = await startRun({ automatic: true, onlyPlatform, listOnly: !allowClaims || settings.listOnly });
  // A scan owns the shared lock and cannot perform the scheduled claim for us.
  if (!result && !onlyPlatform) await scheduleOfflineRetry(2);
  if (result && !onlyPlatform && allowClaims && settings.extras.indiegalaWheel && !settings.listOnly && !result.message.includes('cancelled')) {
    const state = await getState();
    if (state.enabled.indiegala && state.settings.autoClaim && state.settings.extras.indiegalaWheel &&
        !state.settings.listOnly && state.settings.storeAutoClaim.indiegala !== false && state.loginState.indiegala === true &&
        (await grantedGroups()).has('indieGala')) await coordinator.enqueue([{...claimJob(dailyWheel(Date.now())),automatic:true}]);
  }
  return result;
}

// ---------- message handling ----------

let redemptionWrites: Promise<unknown> = Promise.resolve();
function serializeRedemption<T>(operation: () => Promise<T>): Promise<T> {
  const result = redemptionWrites.then(operation);
  redemptionWrites = result.catch(() => {});
  return result;
}

async function handleRedeemCode(data: { title: string; store: RedemptionStore; code: string; url: string }): Promise<void> {
  const now = Date.now();
  let item = buildPending({ store: data.store, code: data.code, title: data.title, url: data.url }, now);
  // The code is saved FIRST. Nothing below can lose it.
  const list = await updateValue('pendingRedemptions', current => addPending(current, item));
  item = list.find(p => p.store === item.store && p.code.toUpperCase() === item.code.toUpperCase())!;
  await log('info', `Code for "${data.title}" saved.`, data.store === 'steam' ? 'indiegala' : 'primegaming');

  const state = await getState();
  const opened = await startRedeemForPending(item, state);
  void opened;
  const after = await getValue('pendingRedemptions');
  const stillThere = after.find((p) => p.id === item.id);
  if (stillThere && !stillThere.note) {
    const targetUrl = redemptionTarget(item.store);
    const group = redeemGroupFor(item.store);
    const granted = group ? await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]) : item.store === 'steam';
    const note = !targetUrl
      ? 'Redeem this code on the store page.'
      : !granted
        ? 'Allow this store in Settings, or redeem it yourself.'
        : state.settings.listOnly
          ? 'List-only mode: redeem this code yourself.'
          : !allowsAutomaticRedemption(item.store, state)
            ? 'Automatic redemption is off: redeem this code yourself.'
            : 'Redeem this code on the store page.';
    await updateValue('pendingRedemptions', current => current.map(p => p.id === item.id && !p.note ? {...p,note} : p));
  }
}

async function handleMessage(message: AppMessage, sender: SenderInfo): Promise<unknown> {
  const tabId = sender.tab?.id;
  const data = message.data as Record<string, unknown> | undefined;

  const fromPopup = sender.id === browser.runtime.id && sender.url === browser.runtime.getURL('/popup.html');
  const contentActions = new Set(['claimTabReady', 'skipTabReady', 'ageCheckReady', 'claimReport', 'redeemCode', 'redeemReport', 'reportLoginState', 'bringTabToFront']);
  if (!fromPopup && (!contentActions.has(message.action) || sender.id !== browser.runtime.id || tabId == null || sender.frameId !== 0)) {
    throw new Error('Untrusted message sender');
  }
  // Startup has already reconciled the queue. A control request must not start another job first.
  switch (message.action) {
    case 'refreshLoginState': {
      const platform = data?.platform as PlatformId;
      const session = await refreshStoreLogin(platform);
      // A Settings check can repair a stale listing. Never start a scan during claim preflight.
      const healthStatus = (await getValue('health'))[platform]?.status ?? '';
      if (data?.syncOffers === true && session.login === true && !('recent' in session) &&
          !isRunInProgress() && (await getValue('enabled'))[platform] &&
          (platform === 'primegaming' || ['auth', 'refused', 'tab-needed'].includes(healthStatus))) {
        const summary = await startRun({ force: true, listOnly: true, onlyPlatform: platform });
        if (summary) {
          const check = (await getValue('health'))[platform];
          if (check?.status === 'tab-needed') return { ...session, message: 'Signed in. ' + check.message };
          if (summary.failed) return { ...session, message: 'Signed in. Offers could not be updated. See Health for details.' };
          if (check?.manualOffers) return { ...session, message: 'Signed in. Offers synced from Claim Games. Confirm eligibility on Luna.' };
        }
      }
      return session;
    }
    case 'queueControl': {
      const action = data?.action;
      if (action === 'show') {
        if (typeof data?.token !== 'string' || !await coordinator.showTask(data.token))
          throw new Error('The original task page has changed or closed. Check your open store tabs, then choose Recover.');
        return { ok: true };
      }
      if (action === 'skip') {
        if (typeof data?.token !== 'string' || !await coordinator.skip(data.token))
          throw new Error('This game has already moved in the queue. Check its current status.');
        return { ok: true };
      }
      if (!['pause', 'resume', 'cancel', 'close', 'continue', 'recover'].includes(String(action))) throw new Error('Unknown queue control');
      const before = coordinator.snapshot().active;
      await coordinator.control(action as 'pause' | 'resume' | 'cancel' | 'close' | 'continue' | 'recover');
      const after = coordinator.snapshot().active;
      if (before && after?.attempt === before.attempt && after.phase === 'running' && !after.issued && after.tabId != null) {
        if (action === 'continue' && before.phase === 'human') {
          const resumed = await browser.tabs.sendMessage(after.tabId, { target: 'content', action: 'queueContinue' }, { frameId: 0 }).catch(() => null);
          if (!resumed?.ok) {
            await coordinator.restoreHumanHold(before, 'The store page did not respond. Check your library and close the task tab before retrying.');
            throw new Error('The store page did not respond. Check your library and close the task tab before retrying.');
          }
        } else if (action === 'resume' && before.phase === 'running') {
          // A document may have requested its first assignment while paused.
          await browser.tabs.sendMessage(after.tabId, { target: 'content', action: 'queueResume' }, { frameId: 0 }).catch(() => {});
        }
      }
      return { ok: true };
    }
    case 'retryClaim': {
      const previous = coordinator.snapshot().history.find(h => h.job.id === data?.id);
      if (!previous) throw new Error('This task is no longer available. Refresh the list.');
      if (previous.job.kind === 'claim') {
        const state = await getState();
        const old = previous.job.game;
        const game = state.games[old.platform]?.current.find(item => item.key === old.key);
        const review = game && classifyGame(game, state, Date.now()).review;
        if (!game || !review || review.token !== data?.token)
          throw new Error('This result changed. Check the current game card before retrying.');
        if (claimPrerequisites([game], await grantedGroups(), state.loginState, true).length) throw new Error('Allow access and sign in through Settings before retrying.');
        return { started: (await coordinator.enqueue([claimJob(game)], true, review.token)) > 0 };
      }
      const item = (await getValue('pendingRedemptions')).find(item => previous.job.kind === 'redeem' && item.id === previous.job.redemptionId);
      if (!item) throw new Error('This code is no longer pending.');
      await assertRedeemPermission(item.store);
      return { started: (await coordinator.enqueue([{...previous.job,automatic:false}], true)) > 0 };
    }
    case 'claimNow': {
      if (isRunInProgress()) return { started: false, message: 'A check is already running.' };
      const settings = await getValue('settings');
      void startRun({ force: true, listOnly: !settings.autoClaim || settings.listOnly });
      return { started: true };
    }
    case 'listOnlyNow': {
      void startRun({ force: true, listOnly: true });
      return { started: true };
    }
    case 'checkAllStores': {
      return await startCheckAll();
    }
    case 'cancelCheck': {
      cancelRun();
      return { ok: true };
    }
    case 'retryStore': {
      const platform = data?.platform as PlatformId | undefined;
      if (!platform || !getAdapter(platform)) throw new Error('Unknown store.');
      const adapter = getAdapter(platform)!;
      if (adapter.accessGroup && !(await grantedGroups()).has(adapter.accessGroup)) throw new Error(`Allow ${adapter.displayName} in Settings first.`);
      const result = await startRun({ force: true, listOnly: true, onlyPlatform: platform });
      if (!result) return { started: false, message: 'A check is already running.' };
      const health = (await getValue('health'))[platform];
      return { started: true, message: result.failed ? health?.message ?? result.message : result.message };
    }
    case 'claimOne': {
      const platform = data?.platform as PlatformId;
      const gameKey = data?.gameKey as string;
      const state = await getState();
      const game = state.games[platform]?.current.find((g) => g.key === gameKey);
      if (!game || classifyGame(game, state, Date.now()).state !== 'claimable') throw new Error('This offer is no longer available to claim. Refresh the list.');
      const blocks = claimPrerequisites([game], await grantedGroups(), state.loginState, true);
      if (blocks.length) throw new Error('Allow store access and sign in before claiming. Open Settings to manage stores.');
      return { started: (await coordinator.enqueue([claimJob(game)])) > 0 };
    }
    case 'claimAll': {
      // One message adds the whole list at once, so the queue total is fixed (1 of N).
      const items = data?.games as Array<{ platform: PlatformId; gameKey: string }> | undefined;
      if (!Array.isArray(items) || items.length === 0) return { started: false, count: 0 };
      const state = await getState();
      const tasks: QueueJob[] = [];
      for (const item of items) {
        if (!item || typeof item.platform !== 'string' || typeof item.gameKey !== 'string') throw new Error('Invalid offer. Refresh the list.');
        const game = state.games[item.platform]?.current.find((g) => g.key === item.gameKey);
        if (!game || game.platform !== item.platform || classifyGame(game, state, Date.now()).state !== 'claimable') {
          throw new Error('One or more offers changed. Check now and review the list before claiming.');
        }
        tasks.push(claimJob(game));
      }
      const blocks = claimPrerequisites(tasks.flatMap(t => t.kind === 'claim' ? [t.game] : []), await grantedGroups(), state.loginState, true);
      if (blocks.length) throw new Error('Allow access and sign in to every selected store before Claim all. Open Settings to manage stores.');
      const count = await coordinator.enqueue(tasks);
      return { started: count > 0, count };
    }
    case 'claimTabReady': {
      if (tabId == null || !sender.url) return null;
      const pendingActive = coordinator.snapshot().active;
      let redeemItem: PendingRedemption | undefined;
      if (pendingActive?.phase === 'running' && !pendingActive.issued && pendingActive.job.kind === 'redeem' && pendingActive.tabId === tabId) {
        redeemItem = (await getValue('pendingRedemptions')).find(p => p.id === (pendingActive.job as { redemptionId: string }).redemptionId);
        if (!redeemItem) {
          await coordinator.control('pause');
          return null;
        }
      }
      const a = await coordinator.ready(tabId, sender.url, sender.documentId);
      if (!a) {
        const skipped = coordinator.skippedLease(tabId, sender.url);
        if (skipped) return { attempt: skipped, game: null, skipOnly: true } satisfies ClaimTabAssignment;
        const ageAttempt = coordinator.ageCheckLease(tabId, sender.url);
        if (ageAttempt) return { attempt: ageAttempt, game: null, ageCheckOnly: true } satisfies ClaimTabAssignment;
        const attempt = coordinator.verificationLease(tabId, sender.url);
        return attempt ? { attempt, game: null, verificationOnly: true } satisfies ClaimTabAssignment : null;
      }
      if (a.job.kind === 'claim') return { game: a.job.game, attempt: a.attempt } satisfies ClaimTabAssignment;
      const item = redeemItem ?? (await getValue('pendingRedemptions')).find(p => p.id === (a.job as { redemptionId: string }).redemptionId);
      return item ? { game: null, attempt: a.attempt, redeem: { id: item.id, code: item.code, title: item.title, store: item.store } } : null;
    }
    case 'ageCheckReady': {
      if (tabId == null || !sender.url || typeof data?.attempt !== 'string') return { ok: false };
      return { ok: await coordinator.holdAgeCheck(tabId, sender.url, data.attempt) };
    }
    case 'skipTabReady': {
      if (tabId == null || !sender.url || !data?.attempt || coordinator.skippedLease(tabId, sender.url) !== data.attempt) return { ok: false };
      await coordinator.tick();
      return { ok: true };
    }
    case 'claimReport': {
      const report = message.data as ClaimReport;
      const a = coordinator.snapshot().active;
      if (!coordinator.accepts(tabId, sender.url, report?.attempt, sender.documentId) || !a || a.job.kind !== 'claim' || a.job.platform !== report?.platform || a.job.game.key !== report.gameKey) return { ok: false };
      const outcome = report.outcome;
      if (a.job.game.extra?.wheel === true) {
        if (!['wheel-reward', 'wheel-skipped', 'needs-user', 'unconfirmed', 'rate-limited'].includes(outcome?.kind)) return {ok:false};
        if (outcome.kind === 'wheel-reward' || outcome.kind === 'wheel-skipped') {
          await log('info', outcome.kind === 'wheel-reward' ? 'IndieGala wheel prize confirmed.' : 'IndieGala had no verified free spin available.', 'indiegala');
        }
      } else if (!outcome || !['claimed', 'already-owned', 'failed', 'unconfirmed', 'needs-user', 'signed-out', 'priced', 'unavailable-region', 'not-found', 'store-changed', 'rate-limited'].includes(outcome.kind)) return { ok: false };
      const kind = outcome.kind === 'failed' && outcome.note === 'reload-once' ? 'reload-once' : outcome.kind;
      return { ok: await coordinator.report(tabId!, report.attempt!, { ...outcome, kind }, sender.url!, sender.documentId) };
    }
    case 'redeemCode': {
      const a = coordinator.snapshot().active;
      const wheel = a?.job.kind === 'claim' && a.job.platform === 'indiegala' && a.job.game.extra?.wheel === true;
      if (!coordinator.accepts(tabId, sender.url, data?.attempt, sender.documentId) || a?.job.kind !== 'claim' || (!wheel && a.job.platform !== 'primegaming') || a.job.game.key !== data?.gameKey || typeof data?.code !== 'string' || data.code.length > 256) return { ok: false };
      // Derive title, target and URL from our assignment, never from page message data.
      if (!data.code.trim() || (wheel && !/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){2,4}$/i.test(data.code))) return {ok:false};
      const store = wheel ? 'steam' : a.job.game.extra?.externalStore as RedemptionStore ?? 'other';
      await serializeRedemption(() => handleRedeemCode({ title: a.job.title, store, code: data.code as string, url: '' }));
      return { ok: true };
    }
    case 'redeemReport': {
      if (tabId == null || !sender.url || typeof data?.attempt !== 'string') return { ok: false };
      const a = coordinator.snapshot().active;
      if (a?.job.kind !== 'redeem' || a.job.redemptionId !== data?.id || typeof data?.ok !== 'boolean') return { ok: false };
      if (!data.ok && coordinator.accepts(tabId, sender.url, data.attempt, sender.documentId)) {
        const redemptionId = a.job.redemptionId;
        const safeNote = safeRedeemNote(data.note);
        if (safeNote) {
          await updateValue('pendingRedemptions', items =>
            items.map(p => p.id === redemptionId ? { ...p, note: safeNote } : p));
        }
      }
      if (a.job.platform==='steam' && data.needsUser===true) return {ok:await coordinator.report(tabId,data.attempt,{kind:'needs-user'},sender.url,sender.documentId)};
      return { ok: await coordinator.report(tabId, data.attempt, data.rateLimit && typeof data.rateLimit === 'object' ? { kind: 'rate-limited', retryAfter: (data.rateLimit as { retryAfter?: string }).retryAfter } : { kind: data.ok ? 'claimed' : 'unconfirmed' }, sender.url, sender.documentId) };
    }
    case 'reportLoginState': {
      if (tabId == null || !sender.url) return { ok: false };
      const platform = data?.platform as PlatformId;
      const adapter = getAdapter(platform);
      if (platform === 'itch' && !sender.url.startsWith('https://itch.io/')) return { ok: false };
      if (platform === 'primegaming' && !sender.url.startsWith('https://luna.amazon.com/')) return { ok: false };
      if (sender.tab && !isDefaultContextTab(sender.tab)) return { ok: false };
      if (sender.tab && sender.tab.active === false && coordinator.snapshot().active?.tabId !== tabId) return { ok: false };
      if (adapter && matchesStoreUrl(sender.url, adapter.contentMatches) && (data?.login === true || data?.login === false)) await recordLoginState(platform, data.login);
      return { ok: true };
    }
    case 'bringTabToFront': {
      if (coordinator.accepts(tabId, sender.url, data?.attempt, sender.documentId)) {
        await coordinator.focus(tabId!, sender.url!, data?.attempt as string, sender.documentId);
      }
      return { ok: true };
    }
    case 'dismissPending': {
      const id = data?.id as string;
      return serializeRedemption(async () => {
        const queue = coordinator.snapshot();
        if ([queue.active?.job, ...queue.waiting].some(job => job?.kind === 'redeem' && job.redemptionId === id)) {
          throw new Error('Cancel the queued redemption before dismissing its code.');
        }
        await updateValue('pendingRedemptions', list => removePending(list, id));
        return { ok: true };
      });
    }
    case 'retryPending': {
      return serializeRedemption(async () => {
        const item = (await getValue('pendingRedemptions')).find(p => p.id === data?.id);
        if (!item) return { ok: false };
        await assertRedeemPermission(item.store);
        return { ok: await openRedeemTab(item, true) };
      });
    }
    case 'saveSettings': {
      if (!message.data) throw new Error('No settings received.');
      await updateValue('settings', current => mergeSettingsPatch(current, message.data));
      await initializeAlarms();
      return { ok: true };
    }
    case 'syncPermissions':
    case 'completePendingPermission': {
      await completePendingPermission();
      await syncRuntimeContentScripts();
      return { ok: true };
    }
    case 'getFreeGames': {
      return { ok: true };
    }
    default:
      return undefined;
  }
}

export default defineBackground(() => {
  const setup = async () => {
    await runMigrations();
    if (!isRunInProgress() && (await getValue('runState')).running) {
      await setValue('runState', { running: false, startedAt: null, current: null, message: null });
    }
    await browser.alarms.create(QUEUE_POLL, { periodInMinutes: 1 });
    await completePendingPermission();
    await syncRuntimeContentScripts();
    await coordinator.initialize();
    void syncExpiry().catch(()=>{});
    await initializeAlarms();
    await updateBadge();
  };
  let startupError: string | undefined;
  let lastReviewsJson = '';
  let ready = setup();
  let recovering: Promise<void> | null = null;
  void ready.catch(() => { startupError = 'Queue startup failed. Use Recover before starting more claims.'; });

  browser.runtime.onInstalled.addListener(async (details) => {
    await ready;
    await runMigrations();
    const now = Date.now();
    if (details.reason === 'install') {
      await setValue('settings', { ...(await getValue('settings')), autoClaim: false });
      await setValue('installedAt', now);
      await setValue('gracePending', true);
      await log('info', 'LootClaimer installed. Open Settings to allow stores and sign in. Automatic claiming is off until you enable it in Settings.');
    }
    await setValue('installedVersion', PRODUCT_VERSION);
    await initializeAlarms();
    await syncRuntimeContentScripts();
    await updateBadge();
    if (details.reason === 'install' && !(await getValue('welcomeDismissed'))) {
      await browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') })
        .then(() => setValue('welcomeDismissed', true))
        .catch(() => log('warn', 'Welcome page unavailable. Open Settings from the toolbar.'));
    }
  });

  browser.runtime.onStartup.addListener(() => {
    void ready.then(async () => {
      const {settings, lastScheduledAt, enabled} = await getState();
      if (Object.values(enabled).some(Boolean) && isScheduledRunDue(Date.now(), lastScheduledAt, settings)) {
        await scheduledRun();
      }
    }).catch(() => log('warn', 'Startup check failed. Use Check now to try again.'));
  });

  browser.permissions.onAdded.addListener(() => {
    void completePendingPermission().then(() => syncRuntimeContentScripts());
  });
  browser.permissions.onRemoved.addListener(() => {
    void syncRuntimeContentScripts();
  });

  // Wake a staged job as soon as the browser commits the extension page.
  // The coordinator still verifies the full URL and exact tab before navigation.
  browser.tabs.onUpdated.addListener((id, change, tab) => {
    // Only inspect already-authorized store pages. Never navigate an account tab.
    if (change.status === 'complete' && tab?.url) {
      const page = tab.url;
      const platform = page.startsWith('https://www.fanatical.com/') ? 'fanatical'
        : page.startsWith('https://store.ubisoft.com/') ? 'ubisoft'
        : /^https:\/\/luna\.amazon\.com\/claims\/home\/?(?:[?#]|$)/.test(page) ? 'primegaming' : null;
      if (platform) setTimeout(async () => {
        try {
          await ready;
          if (!(await getValue('enabled'))[platform]) return;
          await refreshStoreLogin(platform);
          if (platform !== 'primegaming' || isRunInProgress() || coordinator.snapshot().active) return;
          const status = (await getValue('health')).primegaming?.status;
          if (status === 'refused' || status === 'tab-needed' || status === 'auth' || status === 'unknown')
            await startRun({ force: true, listOnly: true, onlyPlatform: platform });
        } catch { /* Navigation or revoked access. Leave the next manual check available. */ }
      }, 2500);
    }
    if (!change.url?.startsWith(browser.runtime.getURL('/queue-stage.html') + '#')) return;
    const stageUrl = change.url;
    void ready.then(() => {
      const active = coordinator.snapshot().active;
      if (active?.phase === 'staged' && active.tabId === id && stageUrl.endsWith('#' + active.attempt))
        return coordinator.tick();
    }).catch(() => {});
  });

  browser.tabs.onRemoved.addListener(() => {
    void ready.then(() => coordinator.tick()).catch(() => {});
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const progress = changes.claimState as { oldValue?: StorageSchema['claimState']; newValue?: StorageSchema['claimState'] } | undefined;
    let reviewsChanged = false;
    if (progress) {
      const nextJson = JSON.stringify(progress.newValue?.reviews ?? null);
      if (nextJson !== lastReviewsJson) {
        lastReviewsJson = nextJson;
        reviewsChanged = JSON.stringify(progress.oldValue?.reviews ?? null) !== nextJson;
      }
    }
    if (reviewsChanged || ['games','enabled','claimed','settings','unavailable'].some(key=>key in changes)) void syncExpiry().catch(()=>{});
    if ('games' in changes || 'enabled' in changes) void syncEpicRelease().catch(() => {});
    if (reviewsChanged || 'settings' in changes || 'games' in changes || 'claimed' in changes || 'unavailable' in changes) void updateBadge();
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    void (async () => {
      await ready;
      if (alarm.name === QUEUE_ALARM || alarm.name === QUEUE_POLL) {
        await coordinator.tick();
        if (alarm.name === QUEUE_POLL) await updateBadge();
        return;
      }
      if (alarm.name === EXPIRY_ALARM) { await syncExpiry(); return; }
      if (alarm.name === EPIC_RELEASE_ALARM) {
        if (!(await getValue('enabled')).epic) return;
        const result = await scheduledRun('epic');
        if (!result) await browser.alarms.create(EPIC_RELEASE_ALARM, {delayInMinutes: 2});
        else await syncEpicRelease();
        return;
      }
      if (alarm.name === ALARM_FIRST_GRACE) {
        const gracePending = await getValue('gracePending');
        const settings = await getValue('settings');
        if (!gracePending) return;
        await cancelFirstGrace();
        if (settings.autoClaim) await scheduledRun();
        return;
      }
      if (alarm.name === ALARM_PERIODIC || alarm.name === ALARM_OFFLINE_RETRY) {
        await scheduledRun();
      }
    })().catch(() => {});
  });

  browser.runtime.onMessage.addListener(((message: unknown, sender: SenderInfo, sendResponse: (response: unknown) => void) => {
    if (!isAppMessage(message) || message.target !== 'background') return false;
    if (message.action === 'queueStatus' && sender.id === browser.runtime.id && sender.url === browser.runtime.getURL('/popup.html')) {
      sendResponse({ error: startupError ?? coordinator.error }); return false;
    }
    (message.action === 'queueControl' && (message.data as { action?: string })?.action === 'recover' ? Promise.resolve() : ready).then(() => handleMessage(message, sender))
      .then(async (result) => {
        if (message.action === 'queueControl' && (message.data as { action?: string })?.action === 'recover') {
          if (!recovering) {
            const next = ready.catch(() => {}).then(() => setup()).then(() => { startupError = undefined; }).finally(() => {
              if (recovering === next) recovering = null;
            });
            recovering = next;
            ready = next;
          }
          await recovering;
        }
        sendResponse(result);
      })
      .catch((err) => sendResponse({ error: err instanceof Error ? err.message : String(err) }));
    return true;
  }) as never);
});
