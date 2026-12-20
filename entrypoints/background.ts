import { browser } from 'wxt/browser';
import { PRODUCT_VERSION } from '@/config/brand.ts';
import { ADAPTERS, getAdapter } from '@/core/registry.ts';
import {
  ALARM_FIRST_GRACE,
  ALARM_OFFLINE_RETRY,
  ALARM_PERIODIC,
  EPIC_TAB_HARD_CAP,
  KEEP_ALIVE_INTERVAL,
  OTHER_TAB_SPACING,
} from '@/core/constants.ts';
import {
  getState,
  getValue,
  runMigrations,
  setValue,
  type PendingRedemption,
  type RedemptionStore,
  type RunSummary,
  type StorageSchema,
} from '@/core/storage.ts';
import {
  ClaimQueue,
  waitForTabToClose,
  type QueueTask,
} from '@/core/claimQueue.ts';
import {
  clearAttempt,
  isAttemptDue,
  markClaimed,
  markUnavailable,
  recordAttempt,
} from '@/core/attempts.ts';
import { recordLoginState } from '@/core/loginState.ts';
import { healthRecord, recordHealth, recordOk } from '@/core/health.ts';
import { log } from '@/core/log.ts';
import { runChecks, type RunnerDeps, type RunOptions } from '@/core/runner.ts';
import { grantedGroups, completePendingPermission } from '@/core/permissions.ts';
import { syncRuntimeContentScripts, hasPermissionForOrigins } from '@/core/runtimeScripts.ts';
import { ACCESS_GROUP_ORIGINS } from '@/core/accessGroups.ts';
import { notifyNewGames, hasNotificationPermission } from '@/core/notify.ts';
import { unclaimedCount } from '@/core/gameView.ts';
import { addPending, applyRedemptionResult, buildPending, removePending } from '@/core/pendingRedemptions.ts';
import {
  cancelFirstGrace,
  clearOfflineRetry,
  configureSchedule,
  initializeAlarms,
  isGraceOver,
  isScheduledRunDue,
  scheduleOfflineRetry,
} from '@/core/scheduler.ts';
import {
  isAppMessage,
  type AppMessage,
  type ClaimReport,
  type ClaimTabAssignment,
  type RedeemReport,
} from '@/core/messaging.ts';
import type { ClaimOutcome, FreeGame, PlatformId } from '@/core/types.ts';

interface PendingTab {
  platform: PlatformId;
  game: FreeGame | null;
  redeem?: { id: string; code: string; title: string; store: string };
}

interface SenderInfo {
  tab?: { id?: number; windowId?: number };
}

const pendingTabs = new Map<number, PendingTab>();
const epicWaiters = new Map<number, () => void>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function setRunState(patch: Partial<StorageSchema['runState']>): Promise<void> {
  const current = await getValue('runState');
  await setValue('runState', { ...current, ...patch });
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

function resolveEpicWaiter(tabId: number | undefined): void {
  if (tabId == null) return;
  const finish = epicWaiters.get(tabId);
  if (finish) finish();
}

function waitEpicTab(tabId: number): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      epicWaiters.delete(tabId);
      resolve();
    };
    epicWaiters.set(tabId, finish);
    waitForTabToClose(tabId, {
      timeoutMs: EPIC_TAB_HARD_CAP,
      pollMs: 1000,
      keepAliveEveryMs: KEEP_ALIVE_INTERVAL,
    })
      .then(finish)
      .catch(finish);
  });
}

async function closeTab(tabId: number | undefined): Promise<void> {
  if (tabId == null) return;
  pendingTabs.delete(tabId);
  try {
    await browser.tabs.remove(tabId);
  } catch {
    // Tab is already gone.
  }
}

// ---------- claim queue ----------

const queue = new ClaimQueue({
  startTab: async (task: QueueTask & { tabId?: number }) => {
    const tabId = await openClaimTab(task.platform, task.game);
    task.tabId = tabId ?? undefined;
  },
  waitEpicDone: async (task: QueueTask & { tabId?: number }) => {
    if (task.tabId != null) await waitEpicTab(task.tabId);
    else await sleep(EPIC_TAB_HARD_CAP);
  },
  sleep,
  random: Math.random,
});

async function openClaimTab(platform: PlatformId, game: FreeGame): Promise<number | null> {
  const adapter = getAdapter(platform);
  if (!adapter) return null;
  const url = adapter.claimUrl ? adapter.claimUrl(game) : game.url;
  try {
    const tab = await browser.tabs.create({ url, active: false });
    if (tab.id == null) return null;
    pendingTabs.set(tab.id, { platform, game });
    await recordAttempt(platform, game.key);
    await log('info', `Opening claim tab: ${game.title}`, platform);
    return tab.id;
  } catch (err) {
    await log('warn', `Could not open claim tab: ${err instanceof Error ? err.message : String(err)}`, platform);
    return null;
  }
}

async function enqueueClaims(platform: PlatformId, games: FreeGame[]): Promise<void> {
  for (const game of games) {
    queue.enqueue({ platform, game });
  }
  void OTHER_TAB_SPACING;
}

// ---------- redeem tabs ----------

function redeemGroupFor(store: RedemptionStore): 'gog' | 'microsoft' | 'legacyGames' | null {
  if (store === 'gog') return 'gog';
  if (store === 'microsoft') return 'microsoft';
  if (store === 'legacyGames') return 'legacyGames';
  return null;
}

/** Open a redeem tab for a pending code. Returns true when the tab was opened. */
async function openRedeemTab(item: PendingRedemption): Promise<boolean> {
  const url = item.url;
  if (!url) return false;
  try {
    const tab = await browser.tabs.create({ url, active: false });
    if (tab.id == null) return false;
    pendingTabs.set(tab.id, {
      platform: 'primegaming',
      game: null,
      redeem: { id: item.id, code: item.code, title: item.title, store: item.store },
    });
    await log('info', `Redeeming "${item.title}" on ${item.store}`, 'primegaming');
    return true;
  } catch {
    return false;
  }
}

async function startRedeemForPending(item: PendingRedemption, state: StorageSchema): Promise<void> {
  if (state.settings.listOnly) return;
  const group = redeemGroupFor(item.store);
  if (!group) return;
  if (!state.settings.extras.primeTargets[item.store as keyof typeof state.settings.extras.primeTargets]) return;
  const granted = await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]);
  if (!granted) return;
  await openRedeemTab(item);
}

// ---------- run ----------

async function startRun(opts: RunOptions & { onlyPlatform?: PlatformId }): Promise<RunSummary | null> {
  if (!opts.automatic) {
    await cancelFirstGrace();
  }
  const adapters = opts.onlyPlatform ? ADAPTERS.filter((a) => a.id === opts.onlyPlatform) : ADAPTERS;
  const deps: RunnerDeps = {
    adapters,
    getState,
    grantedGroups,
    saveList: async (platform, result) => {
      const games = { ...(await getValue('games')) };
      games[platform] = { current: result.current, upcoming: result.upcoming, fetchedAt: Date.now() };
      await setValue('games', games);
    },
    recordLogin: async (platform, value) => {
      if (value === true || value === false) await recordLoginState(platform, value);
    },
    recordHealth,
    onClaimable: async (platform, games) => {
      await enqueueClaims(platform, games);
    },
    openFallbackTab: async (adapter) => {
      if (!adapter.listFallbackUrl) return;
      try {
        const tab = await browser.tabs.create({ url: adapter.listFallbackUrl, active: false });
        if (tab.id != null) {
          // The fallback tab can still report its login state; it is not a claim tab.
          pendingTabs.delete(tab.id);
        }
      } catch {
        // ignore
      }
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
    setRunState: (runState) => {
      void setValue('runState', runState);
    },
    finishRun: async (summary, { offline }) => {
      await setValue('lastRun', summary);
      if (offline) await scheduleOfflineRetry(30);
      else await clearOfflineRetry();
      await log(offline ? 'warn' : 'info', summary.message);
      await updateBadge();
    },
    now: () => Date.now(),
    fetch,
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

async function scheduledRun(): Promise<void> {
  const settings = await getValue('settings');
  if (!settings.autoClaim) return;
  const installedAt = await getValue('installedAt');
  const gracePending = await getValue('gracePending');
  if (!isGraceOver(installedAt, Date.now(), gracePending)) return;
  const lastRun = await getValue('lastRun');
  if (settings.frequency === 'daily') {
    if (!isScheduledRunDue(Date.now(), lastRun?.at ?? null, settings)) return;
  }
  await startRun({ automatic: true });
}

// ---------- message handling ----------

async function handleClaimReport(report: ClaimReport, tabId: number | undefined): Promise<void> {
  const pending = tabId != null ? pendingTabs.get(tabId) : undefined;
  const platform = report.platform;
  const gameKey = report.gameKey;
  const title = report.title ?? pending?.game?.title ?? gameKey;
  const outcome: ClaimOutcome = report.outcome;
  const adapter = getAdapter(platform);
  const name = adapter?.displayName ?? platform;

  const finish = async (close: boolean, message: string, level: 'info' | 'warn' | 'error') => {
    await log(level, `${name}: ${title}: ${message}`, platform);
    if (close) await closeTab(tabId);
    resolveEpicWaiter(tabId);
    await updateBadge();
  };

  switch (outcome.kind) {
    case 'claimed':
    case 'already-owned': {
      await markClaimed(platform, gameKey);
      await recordLoginState(platform, true);
      await recordOk(platform, 'Last claim worked.');
      await clearAttempt(platform, gameKey);
      await finish(true, outcome.kind === 'claimed' ? 'claimed' : 'already in library', 'info');
      return;
    }
    case 'signed-out': {
      await recordLoginState(platform, false);
      await recordHealth(platform, healthRecord('auth', 'You are signed out. Use the Log in link in Settings, then press Claim now.', Date.now()));
      await finish(true, 'signed out. Log in to the store, then try again.', 'warn');
      return;
    }
    case 'unavailable-region': {
      await markUnavailable(platform, gameKey);
      await finish(true, 'not available in your region', 'info');
      return;
    }
    case 'priced': {
      await recordHealth(platform, healthRecord('changed', 'The game is not free on its page (a paid button or price is shown). The claim was aborted.', Date.now()));
      await finish(true, 'not free on its page. Claim aborted.', 'warn');
      return;
    }
    case 'not-found': {
      await finish(true, 'no product page found', 'warn');
      return;
    }
    case 'store-changed': {
      await recordHealth(platform, healthRecord('changed', `Store page changed: ${outcome.note}`, Date.now()));
      await finish(true, `store page changed: ${outcome.note}`, 'warn');
      return;
    }
    case 'needs-user': {
      const reasonText = outcome.reason === 'captcha'
        ? 'Please finish the captcha on the open tab.'
        : outcome.reason === 'security-check'
          ? 'Please finish the security check on the open tab.'
          : outcome.reason === 'age-check'
            ? 'Please answer the age check on the open tab.'
            : 'Please answer the confirmation on the open tab.';
      await recordHealth(platform, healthRecord('auth', reasonText, Date.now()));
      if (tabId != null) {
        try {
          await browser.tabs.update(tabId, { active: true });
        } catch {
          // ignore
        }
      }
      // Keep the tab open for the human; the waiter ends so the queue can move on.
      await log('warn', `${name}: ${title}: needs you: ${reasonText}`, platform);
      resolveEpicWaiter(tabId);
      return;
    }
    case 'failed': {
      if (outcome.note === 'reload-once') {
        // Keep the tab open. The page reloads and the content script asks again.
        await log('info', `${name}: ${title}: reloading the page once`, platform);
        return;
      }
      await recordHealth(platform, healthRecord('unknown', outcome.note, Date.now()));
      await finish(true, `failed: ${outcome.note}`, 'warn');
      return;
    }
  }
}

async function handleRedeemCode(data: { title: string; store: RedemptionStore; code: string; url: string }): Promise<void> {
  const now = Date.now();
  const item = buildPending({ store: data.store, code: data.code, title: data.title, url: data.url }, now);
  // The code is saved FIRST. Nothing below can lose it.
  const list = addPending(await getValue('pendingRedemptions'), item);
  await setValue('pendingRedemptions', list);
  await log('info', `Prime Gaming: code for "${data.title}" saved.`, 'primegaming');

  const state = await getState();
  const opened = data.url ? await startRedeemForPending(item, state) : undefined;
  void opened;
  const after = await getValue('pendingRedemptions');
  const stillThere = after.find((p) => p.id === item.id);
  if (stillThere && !stillThere.note) {
    const group = redeemGroupFor(item.store);
    const granted = group ? await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]) : false;
    const note = !data.url
      ? 'Redeem this code on the store page.'
      : state.settings.listOnly
        ? 'List-only mode: redeem this code yourself.'
        : !granted
          ? 'Allow this store in Settings, or redeem it yourself.'
          : 'Redeem this code on the store page.';
    const updated = after.map((p) => (p.id === item.id ? { ...p, note } : p));
    await setValue('pendingRedemptions', updated);
  }
}

async function openRedeemForItem(item: PendingRedemption): Promise<boolean> {
  if (!item.url) return false;
  const group = redeemGroupFor(item.store);
  if (group) {
    const granted = await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]);
    if (!granted) return false;
  }
  return openRedeemTab(item);
}

async function handleRedeemReport(report: RedeemReport, tabId: number | undefined): Promise<void> {
  const list = await getValue('pendingRedemptions');
  const item = list.find((p) => p.id === report.id);
  if (!item) {
    await closeTab(tabId);
    return;
  }
  const next = applyRedemptionResult(list, item, { ok: report.ok, note: report.note });
  await setValue('pendingRedemptions', next);
  await log(report.ok ? 'info' : 'warn', report.ok ? `Code redeemed for "${item.title}".` : `Code for "${item.title}" kept for you: ${report.note ?? 'not confirmed'}`, 'primegaming');
  await closeTab(tabId);
  resolveEpicWaiter(tabId);
}

async function handleMessage(message: AppMessage, sender: SenderInfo): Promise<unknown> {
  const tabId = sender.tab?.id;
  const data = message.data as Record<string, unknown> | undefined;

  switch (message.action) {
    case 'claimNow': {
      void startRun({ force: true });
      return { started: true };
    }
    case 'listOnlyNow': {
      void startRun({ force: true, listOnly: true });
      return { started: true };
    }
    case 'retryStore': {
      const platform = data?.platform as PlatformId | undefined;
      if (!platform) return { started: false };
      void startRun({ force: true, onlyPlatform: platform });
      return { started: true };
    }
    case 'claimOne': {
      const platform = data?.platform as PlatformId;
      const gameKey = data?.gameKey as string;
      const state = await getState();
      const game = state.games[platform]?.current.find((g) => g.key === gameKey);
      if (!game) return { started: false };
      if (platform === 'epic') {
        queue.enqueue({ platform, game });
      } else {
        await openClaimTab(platform, game);
      }
      return { started: true };
    }
    case 'claimTabReady': {
      if (tabId == null) return null;
      const pending = pendingTabs.get(tabId);
      if (!pending) return null;
      // A claim tab can reload once (age gate, Cloudflare): keep the assignment until it reports.
      const assignment: ClaimTabAssignment = { game: pending.game, ...(pending.redeem ? { redeem: pending.redeem } : {}) };
      return assignment;
    }
    case 'claimReport': {
      const report = message.data as ClaimReport;
      if (report && report.platform && report.outcome) await handleClaimReport(report, tabId);
      return { ok: true };
    }
    case 'redeemCode': {
      const d = data as unknown as { title: string; store: RedemptionStore; code: string; url: string };
      if (d?.code) await handleRedeemCode(d);
      return { ok: true };
    }
    case 'redeemReport': {
      await handleRedeemReport(message.data as RedeemReport, tabId);
      return { ok: true };
    }
    case 'reportLoginState': {
      const platform = data?.platform as PlatformId;
      const login = data?.login;
      if (platform && (login === true || login === false)) await recordLoginState(platform, login);
      return { ok: true };
    }
    case 'bringTabToFront': {
      if (tabId != null) {
        try {
          const tab = await browser.tabs.get(tabId);
          await browser.tabs.update(tabId, { active: true });
          if (tab.windowId != null) await browser.windows.update(tab.windowId, { focused: true });
        } catch {
          // ignore
        }
      }
      return { ok: true };
    }
    case 'dismissPending': {
      const id = data?.id as string;
      const list = removePending(await getValue('pendingRedemptions'), id);
      await setValue('pendingRedemptions', list);
      return { ok: true };
    }
    case 'retryPending': {
      const id = data?.id as string;
      const item = (await getValue('pendingRedemptions')).find((p) => p.id === id);
      if (!item) return { ok: false };
      const opened = await openRedeemForItem(item);
      if (!opened) {
        await log('warn', `Could not open the redeem page for "${item.title}". Allow this store in Settings.`, 'primegaming');
      }
      return { ok: opened };
    }
    case 'saveSettings': {
      const settings = message.data as StorageSchema['settings'];
      if (settings) {
        await setValue('settings', settings);
        await configureSchedule(settings);
      }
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
    await initializeAlarms();
    await syncRuntimeContentScripts();
    await completePendingPermission();
    await updateBadge();
  };
  void setup();

  browser.runtime.onInstalled.addListener(async (details) => {
    await runMigrations();
    const now = Date.now();
    if (details.reason === 'install') {
      await setValue('installedAt', now);
      await setValue('gracePending', true);
      await log('info', 'LootClaimer installed. Automatic claims start 30 minutes after install, or right away when you press Claim now.');
    }
    await setValue('installedVersion', PRODUCT_VERSION);
    await initializeAlarms();
    await syncRuntimeContentScripts();
    await updateBadge();
  });

  browser.runtime.onStartup.addListener(() => {
    void setup();
  });

  browser.permissions.onAdded.addListener(() => {
    void completePendingPermission().then(() => syncRuntimeContentScripts());
  });
  browser.permissions.onRemoved.addListener(() => {
    void syncRuntimeContentScripts();
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    pendingTabs.delete(tabId);
    resolveEpicWaiter(tabId);
  });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if ('games' in changes || 'claimed' in changes || 'unavailable' in changes) void updateBadge();
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    void (async () => {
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
    })();
  });

  browser.runtime.onMessage.addListener(((message: unknown, sender: SenderInfo, sendResponse: (response: unknown) => void) => {
    if (!isAppMessage(message) || message.target !== 'background') return false;
    handleMessage(message, sender)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ error: err instanceof Error ? err.message : String(err) }));
    return true;
  }) as never);
});

export type { PendingTab };
