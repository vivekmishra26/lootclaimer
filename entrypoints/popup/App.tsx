import { openStore, reuseStorePage } from '@/core/openStore';
import { t } from '@/core/i18n';
import { isDefaultContextTab, matchesStoreUrl } from '@/core/storeLinks';
import { isOfferStop } from '@/core/offerReview';
import { claimPrerequisites } from '@/core/prerequisites';
import './queue-controls.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { manifestVersion } from '@/core/version';
import { SUPPORT } from '@/config/links';
import { PRODUCT_NAME } from '@/config/brand';
import { ADAPTERS } from '@/core/registry';
import { ACCESS_GROUP_ORIGINS } from '@/core/accessGroups';
import {
  createDefaults,
  getValue,
  setValue,
  updateValue,
  type PendingRedemption,
  type Settings as SettingsType,
  type StorageSchema,
  type StoreCheckResult,
} from '@/core/storage';
import { useStorageValue } from '@/hooks/useStorageValue';
import { PLATFORM_LABELS, unclaimedCount } from '@/core/gameView';
import { buildProblemReport } from '@/core/problemReport';
import { clearLog } from '@/core/log';
import { sendQueueMessage } from '@/core/messaging';
import { allowStores, grantedGroups, hasAccessFor, markPendingPermission, setStoreEnabled } from '@/core/permissions';
import { requestNotificationPermission, seedSeenGames } from '@/core/notify';
import { CHECK_COOLDOWN_MS } from '@/core/runner';
import type { StoreAdapter } from '@/core/adapter';
import type { AccessGroupId, FreeGame, PlatformId } from '@/core/types';
import { GamesList } from '@/components/GamesList.tsx';
import { LibraryList } from '@/components/LibraryList.tsx';
import { Settings } from '@/components/Settings.tsx';
import { HealthDialog } from '@/components/HealthDialog.tsx';
import { ActivityLog } from '@/components/ActivityLog.tsx';
import { PendingRedemptions } from '@/components/PendingRedemptions.tsx';
import { Icon } from '@/components/Icon.tsx';
import { Footer } from '@/components/Footer.tsx';
import { SupportPrompt } from '@/components/SupportPrompt.tsx';
import type { SupportPromptState } from '@/core/supportPrompt';

type TabId = 'games' | 'library' | 'settings' | 'activity';

const TABS: Array<{ id: TabId; label: string; icon: 'list' | 'library' | 'settings' | 'activity' }> = [
  { id: 'games', label: t('games', 'Games'), icon: 'list' },
  { id: 'library', label: t('library', 'Library'), icon: 'library' },
  { id: 'settings', label: t('settings', 'Settings'), icon: 'settings' },
  { id: 'activity', label: t('activity', 'Activity'), icon: 'activity' },
];

function stripLabel(result: StoreCheckResult | undefined): string {
  if (!result) return 'Not checked';
  switch (result.status) {
    case 'ok':
      return result.free === 0 ? 'None free' : result.free === 1 ? '1 free game' : `${result.free} free games`;
    case 'none':
      return 'No current offers';
    case 'signed-out':
      return 'Sign in needed';
    case 'tab-needed':
      return 'Open store tab';
    case 'access-needed':
      return 'Access needed';
    case 'refused':
      return result.message?.includes('security verification') ? 'Verification needed' : 'Store refused check';
    case 'network-error':
      return 'Network error';
    case 'store-changed':
      return 'Page changed';
    case 'prime-no-membership':
      return 'No membership';
    default:
      return 'Not checked';
  }
}

export default function App({ initialSettings }: { initialSettings?: SettingsType } = {}) {
  const defaults = useMemo(() => createDefaults(), []);
  const [settings, setSettingsState] = useStorageValue('settings', initialSettings ?? defaults.settings);
  const [enabled] = useStorageValue('enabled', defaults.enabled);
  const [games] = useStorageValue('games', defaults.games);
  const [claimed] = useStorageValue('claimed', defaults.claimed);
  const [library] = useStorageValue('library', defaults.library);
  const [attempts] = useStorageValue('attempts', defaults.attempts);
  const [unavailable] = useStorageValue('unavailable', defaults.unavailable);
  const [loginState] = useStorageValue('loginState', defaults.loginState);
  const [health] = useStorageValue('health', defaults.health);
  const [lastRun] = useStorageValue('lastRun', defaults.lastRun);
  const [claimState] = useStorageValue('claimState', defaults.claimState);
  const [runState] = useStorageValue('runState', defaults.runState);
  const [lastCheckAt] = useStorageValue('lastCheckAt', defaults.lastCheckAt);
  const [lastCheckResults] = useStorageValue('lastCheckResults', defaults.lastCheckResults);
  const [lastCheckSummary] = useStorageValue('lastCheckSummary', defaults.lastCheckSummary);
  const [activityLog, setActivityLog] = useStorageValue('activityLog', defaults.activityLog);
  const [pendingRedemptions] = useStorageValue('pendingRedemptions', defaults.pendingRedemptions);
  const [totalClaimed] = useStorageValue('totalClaimed', defaults.totalClaimed);
  const [supportPrompt, setSupportPromptState] = useStorageValue('supportPrompt', defaults.supportPrompt);

  const [pendingRequest, setPendingRequest] = useState<{ games: FreeGame[]; retryToken?: string }>({ games: [] });
  const pendingClaims = pendingRequest.games;
  const [skipping, setSkipping] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const queueBusyRef = useRef(false);
  const queueRequest = useCallback(
    async (action: 'claimOne' | 'claimAll' | 'queueControl' | 'retryClaim' | 'retryPending', data: unknown) => {
      if (queueBusyRef.current) return;
      queueBusyRef.current = true;
      setQueueError(null);
      try {
        const result = (await sendQueueMessage({ target: 'background', action, data })) as { started?: boolean };
        if (result?.started === false || (result as { ok?: boolean })?.ok === false)
          setQueueError(
            'No new task was queued. It may already be queued or the game list has changed. Check the queue, or scan again.',
          );
      } catch (error) {
        setQueueError(error instanceof Error ? error.message : 'Queue request failed. Use Recover.');
      } finally {
        queueBusyRef.current = false;
      }
    },
    [],
  );

  useEffect(() => {
    void sendQueueMessage({ target: 'background', action: 'queueStatus' }).catch((error) =>
      setQueueError(error instanceof Error ? error.message : 'Queue unavailable. Use Recover.'),
    );
  }, []);

  const skipGame = async (token: string) => {
    if (skipping) return;
    setSkipping(token);
    try { await queueRequest('queueControl', { action: 'skip', token }); }
    finally { setSkipping(null); }
  };

  const setup = window.self !== window.top && window.name === 'lootclaimer-setup';
  const [tab, selectTab] = useState<TabId>(setup ? 'settings' : 'games');
  useEffect(() => {
    document.body.scrollTop = 0;
  }, [tab]);
  const [storeFilter, setStoreFilter] = useState<PlatformId | 'all'>('all');
  const [dismissedClaimAt, setDismissedClaimAt] = useState<number | null>(null);
  const [granting, setGranting] = useState<PlatformId | null>(null);
  const [grantNote, setGrantNote] = useState<string | null>(null);
  const [loginFeedback, setLoginFeedback] = useState<{ platform: PlatformId; message: string } | null>(null);
  const setTab = useCallback((id: TabId) => {
    setGrantNote(null);
    setLoginFeedback(null);
    selectTab(id);
  }, []);
  const [loginChecking, setLoginChecking] = useState<PlatformId | null>(null);
  const refreshLogin = async (platform: PlatformId) => {
    setGrantNote(null);
    setLoginFeedback(null);
    setLoginChecking(platform);
    try {
      const result = (await sendQueueMessage({
        target: 'background',
        action: 'refreshLoginState',
        data: { platform, syncOffers: true },
      })) as { message?: string };
      setLoginFeedback({ platform, message: result?.message ?? 'No sign-in result. Please try again.' });
    } catch (error) {
      setLoginFeedback({ platform, message: error instanceof Error ? error.message : 'Sign-in check failed. Try again.' });
    } finally {
      setLoginChecking(null);
    }
  };
  useEffect(() => {
    if (tab === 'games' && (pendingClaims.length || queueError)) {
      document
        .querySelector<HTMLElement>('[aria-label="Claim requirements"], [aria-label="Claim queue controls"]')
        ?.scrollIntoView?.({ block: 'center' });
    }
  }, [pendingClaims, queueError, tab]);
  const [healthOpen, setHealthOpen] = useState(false);
  const [granted, setGranted] = useState<ReadonlySet<AccessGroupId>>(new Set());
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshGranted = useCallback(() => {
    grantedGroups()
      .then((set) =>
        setGranted((prev) => {
          if (prev.size === set.size && [...set].every((g) => prev.has(g))) return prev;
          return set;
        }),
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshGranted();
    window.addEventListener('focus', refreshGranted);
    browser.permissions.onAdded?.addListener(refreshGranted);
    browser.permissions.onRemoved?.addListener(refreshGranted);
    return () => {
      window.removeEventListener('focus', refreshGranted);
      browser.permissions.onAdded?.removeListener(refreshGranted);
      browser.permissions.onRemoved?.removeListener(refreshGranted);
    };
  }, [refreshGranted]);

  // A sign-in may finish in an existing tab, without a new content-script event.
  // Check only open, authorized store tabs. Never open a store on popup mount.
  useEffect(() => {
    let disposed = false;
    const refreshOpenStores = async () => {
      if (document.hidden) return;
      const stores = ADAPTERS.filter(a => enabled[a.id] && (!a.accessGroup || granted.has(a.accessGroup)));
      if (!stores.length) return;
      const tabs = await browser.tabs.query({ url: stores.flatMap(a => a.contentMatches) });
      if (disposed) return;
      for (const store of stores) {
        if (!tabs.some(t => !t.discarded && isDefaultContextTab(t) && t.url && matchesStoreUrl(t.url, store.contentMatches))) continue;
        void sendQueueMessage({ target: 'background', action: 'refreshLoginState', data: { platform: store.id } })
          .catch(() => { /* The store may be navigating. Manual check remains available. */ });
      }
    };
    const check = () => { void refreshOpenStores().catch(() => {}); };
    check();
    document.addEventListener('visibilitychange', check);
    return () => { disposed = true; document.removeEventListener('visibilitychange', check); };
  }, [enabled, granted]);

  const [allowing, setAllowing] = useState(false);
  const allowAll = async () => {
    setGrantNote(null);
    setAllowing(true);
    try {
      if (!(await allowStores(ADAPTERS))) {
        setGrantNote('Access was not granted. Try again or enable individual stores below.');
        return;
      }
      await sendQueueMessage({ target: 'background', action: 'syncPermissions' });
      refreshGranted();
    } catch {
      setGrantNote('Could not finish setup. Check store access and try again.');
    } finally {
      setAllowing(false);
    }
  };
  const setupLink = !setup && (
    <a className="setup-link" href={browser.runtime.getURL('/welcome.html')} target="_blank" rel="noopener noreferrer">
      Store setup <Icon name="external" size={14} />
    </a>
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'light' || settings.theme === 'dark') root.dataset.theme = settings.theme;
    else delete root.dataset.theme;
  }, [settings.theme]);

  const state: StorageSchema = useMemo(
    () => ({
      ...defaults,
      settings,
      enabled,
      games,
      claimed,
      library,
      attempts,
      unavailable,
      loginState,
      health,
      lastRun,
      claimState,
      runState,
      lastCheckAt,
      lastCheckResults,
      lastCheckSummary,
      activityLog,
      pendingRedemptions,
      totalClaimed,
      supportPrompt,
    }),
    [
      defaults,
      settings,
      enabled,
      games,
      claimed,
      library,
      attempts,
      unavailable,
      loginState,
      health,
      lastRun,
      claimState,
      runState,
      lastCheckAt,
      lastCheckResults,
      lastCheckSummary,
      activityLog,
      pendingRedemptions,
      totalClaimed,
      supportPrompt,
    ],
  );

  const unclaimed = useMemo(() => unclaimedCount(state, nowTick), [state, nowTick]);
  const problemCount = useMemo(() => ADAPTERS.filter((a) => health[a.id] && health[a.id]!.status !== 'ok').length, [health]);
  const autoClaim = settings.autoClaim === true;
  const showCovers = settings.showCovers !== false;
  const coolingDown = !runState.running && lastCheckAt != null && nowTick - lastCheckAt < CHECK_COOLDOWN_MS;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const persistSettings = useCallback(
    (next: SettingsType) => {
      settingsRef.current = next;
      setSettingsState(next);
      void sendQueueMessage({ target: 'background', action: 'saveSettings', data: next }).catch(async () => {
        setGrantNote('Could not apply settings. Check your choices and try again.');
        setSettingsState(await getValue('settings').catch(() => next));
      });
    },
    [setSettingsState],
  );

  const patchSettings = useCallback(
    (patch: Partial<SettingsType>) => {
      const cur = settingsRef.current;
      const next: SettingsType = {
        ...cur,
        ...patch,
        ...(patch.storeAutoClaim ? { storeAutoClaim: { ...cur.storeAutoClaim, ...patch.storeAutoClaim } } : {}),
        ...(patch.extras
          ? {
              extras: {
                ...cur.extras,
                ...patch.extras,
                ...(patch.extras.primeTargets
                  ? { primeTargets: { ...cur.extras.primeTargets, ...patch.extras.primeTargets } }
                  : {}),
              },
            }
          : {}),
      };
      settingsRef.current = next;
      setSettingsState(next);
      void sendQueueMessage({ target: 'background', action: 'saveSettings', data: { patch } }).catch(async () => {
        setGrantNote('Could not apply settings. Check your choices and try again.');
        setSettingsState(await getValue('settings').catch(() => next));
      });
    },
    [setSettingsState],
  );

  const checkNow = useCallback(() => {
    if (runState.running || coolingDown) return;
    const accessible = ADAPTERS.some((a) => enabled[a.id] && (!a.accessGroup || granted.has(a.accessGroup)));
    if (!accessible) {
      setGrantNote('Choose a store in Settings and allow access. Then return to Games and select Check now.');
      selectTab('settings');
      document.body.scrollTop = 0;
      return;
    }
    setGrantNote(null);
    void sendQueueMessage({ target: 'background', action: 'checkAllStores' })
      .then((result) => {
        if (result.started === false) setGrantNote(String(result.message ?? 'Check unavailable. Please try again.'));
      })
      .catch((error) => setGrantNote(error.message));
  }, [runState.running, coolingDown, granted, enabled]);

  const cancelCheck = useCallback(() => {
    void sendQueueMessage({ target: 'background', action: 'cancelCheck' }).catch((error) =>
      setGrantNote(error.message),
    );
  }, []);

  const grantStore = useCallback(
    async (adapter: StoreAdapter) => {
      if (!adapter.accessGroup) return;
      const origins = [...ACCESS_GROUP_ORIGINS[adapter.accessGroup]];
      setGrantNote(null);
      setGranting(adapter.id);
      try {
        // Ask first, while the click still counts as a user gesture.
        const pending = markPendingPermission(adapter.id, adapter.accessGroup);
        const request = browser.permissions.request({ origins }).catch(() => false);
        await pending;
        const ok = await request;
        if (!ok) {
          await setValue('pendingPermission', null);
          setGrantNote(`Access to ${adapter.displayName} was not granted.`);
          return;
        }
        // A granted store is ready to use: turn it on and sync its page scripts.
        await updateValue('enabled', current => current[adapter.id] ? current : { ...current, [adapter.id]: true });
        refreshGranted();
        await sendQueueMessage({ target: 'background', action: 'syncPermissions' });
        setGrantNote(`Access to ${adapter.displayName} is ready. Use Check now on Games to refresh its status.`);
      } catch (error) {
        setGrantNote(error instanceof Error ? error.message : 'Could not enable this store. Please try again.');
      } finally {
        setGranting(null);
      }
    },
    [refreshGranted],
  );

  const toggleStore = useCallback(
    async (adapter: StoreAdapter, on: boolean) => {
      setGrantNote(null);
      if (on) {
        const pending = adapter.accessGroup
          ? markPendingPermission(adapter.id, adapter.accessGroup)
          : Promise.resolve();
        const enabling = setStoreEnabled(adapter, true);
        await pending;
        const ok = await enabling;
        refreshGranted();
        if (!ok) {
          const has = await hasAccessFor(adapter.accessGroup);
          if (!has) await setValue('pendingPermission', null);
          setGrantNote(`Access to ${adapter.displayName} was not granted. Enable the store again to retry.`);
          return;
        }
      } else {
        await setStoreEnabled(adapter, false);
      }
      // Firefox registrations must belong to the background, never the short-lived popup.
      await sendQueueMessage({ target: 'background', action: 'syncPermissions' }).catch(() => {
        setGrantNote('Store access changed. Reopen LootClaimer and check access before claiming.');
      });
    },
    [refreshGranted],
  );

  const toggleNotifications = useCallback(
    async (on: boolean) => {
      if (on) {
        const ok = await requestNotificationPermission();
        if (!ok) {
          setGrantNote('Notifications were not allowed. Enable them in your browser and try again.');
          return;
        }
        await seedSeenGames();
      }
      const current = await getValue('settings');
      persistSettings({ ...current, notifyNewGames: on });
    },
    [persistSettings],
  );

  const openGame = useCallback((game: FreeGame) => {
    const adapter = ADAPTERS.find((a) => a.id === game.platform);
    if (!adapter || !matchesStoreUrl(game.url, adapter.contentMatches)) {
      setGrantNote('This link does not match the store. Refresh the game list.');
      return;
    }
    void browser.tabs
      .create({ url: game.url })
      .catch(() => setGrantNote('Could not open the store. Please try again.'));
  }, []);

  const claimCheckRef = useRef(false);
  const requestClaims = useCallback(
    async (items: FreeGame[], acknowledgeUnknown = false, retryToken?: string) => {
      if (claimCheckRef.current) return;
      claimCheckRef.current = true;
      try {
        const access = await grantedGroups();
        const before = await getValue('loginState');
        const verifying = new Set<PlatformId>();
        await Promise.all([...new Set(items.map(g => g.platform))].map(async platform => {
          if (!acknowledgeUnknown && platform !== 'itch' && platform !== 'fab' && before[platform] === true) return;
          const adapter = ADAPTERS.find(a => a.id === platform);
          if (adapter && (!adapter.accessGroup || access.has(adapter.accessGroup))) {
            const check = await sendQueueMessage({ target: 'background', action: 'refreshLoginState', data: { platform } });
            if (check.verification) verifying.add(platform);
          }
        }));
        const freshLogin = await getValue('loginState');
        const blocked = claimPrerequisites(items, access, freshLogin, acknowledgeUnknown);
        if (blocked.length || verifying.size) {
          setPendingRequest({ games: items, retryToken });
          setQueueError(verifying.size ? 'Finish verification in the existing ' + [...verifying].map(id => PLATFORM_LABELS[id]).join(' and ') + ' tab. Do not refresh it.' : null);
          return;
        }
        setPendingRequest({ games: [] });
        if (retryToken && items.length === 1) {
          const game = items[0]!;
          await queueRequest('retryClaim', { id: `claim:${game.platform}:${game.key}`, token: retryToken });
        } else {
          await queueRequest('claimAll', { games: items.map((g) => ({ platform: g.platform, gameKey: g.key })) });
        }
      } catch (error) {
        setQueueError(error instanceof Error ? error.message : 'Could not check store access. Please try again.');
      } finally {
        claimCheckRef.current = false;
      }
    },
    [queueRequest],
  );
  const claimGame = useCallback(
    (game: FreeGame) => {
      void requestClaims([game]);
    },
    [requestClaims],
  );
  const claimAll = useCallback(
    async (items: FreeGame[]) => {
      await requestClaims(items);
    },
    [requestClaims],
  );

  const retryStore = useCallback(async (platform: PlatformId) => {
    const result = await sendQueueMessage({ target: 'background', action: 'retryStore', data: { platform } });
    return String(result.message ?? 'Check complete.');
  }, []);

  const reportText = useMemo(
    () =>
      buildProblemReport({
        state,
        now: Date.now(),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      }),
    [state],
  );

  const copyReport = useCallback(() => navigator.clipboard.writeText(reportText), [reportText]);

  const updateSupportPrompt = useCallback(
    (next: SupportPromptState) => {
      setSupportPromptState(next);
      void setValue('supportPrompt', next);
    },
    [setSupportPromptState],
  );

  const clearActivity = useCallback(() => {
    void clearLog()
      .then(() => setActivityLog([]))
      .catch(() => setGrantNote('Could not clear activity. Please try again.'));
  }, [setActivityLog]);

  const retryPending = useCallback(
    (item: PendingRedemption) => {
      void queueRequest('retryPending', { id: item.id });
    },
    [queueRequest],
  );

  const dismissPending = useCallback((item: PendingRedemption) => {
    void sendQueueMessage({ target: 'background', action: 'dismissPending', data: { id: item.id } }).catch((error) =>
      setGrantNote(error.message),
    );
  }, []);

  const statusText = runState.running ? (runState.message ?? 'Working') : lastRun ? lastRun.message : 'Ready';

  const runLabel = runState.running
    ? runState.total
      ? `Checking ${Math.min((runState.done ?? 0) + 1, runState.total)} of ${runState.total}...`
      : 'Working'
    : coolingDown
      ? `Check again in ${Math.ceil((CHECK_COOLDOWN_MS - nowTick + lastCheckAt!) / 1000)}s`
      : t('checkNow', 'Check now');
  const progressPct = runState.total ? Math.round(((runState.done ?? 0) / runState.total) * 100) : 0;
  const pendingBlocks = claimPrerequisites(pendingClaims, granted, loginState);
  const readyClaims = pendingClaims.filter(game => !pendingBlocks.some(block => block.platform === game.platform));
  const claimActive = claimState?.active === true;
  const claimTotal = Math.max(claimState?.total ?? 0, claimState?.pending ?? 0, 1);
  const claimDone = Math.max(0, Math.min(claimState?.done ?? 0, claimTotal));
  const claimIndex = Math.min(claimDone + 1, claimTotal);
  const claimPct = Math.round((claimDone / claimTotal) * 100);
  const claimFraction = Math.max(0, Math.min(1, claimDone / claimTotal));
  const claimQueued = Array.isArray(claimState?.queued) ? claimState.queued : [];
  const claimRingC = 2 * Math.PI * 20;
  const lastResult = claimState.lastTotal === 1 ? claimState.results?.[0] : undefined;
  const reviewMessage = lastResult && !lastResult.skipped && (isOfferStop(lastResult.result) || lastResult.result === 'failed')
    ? lastResult.detail ?? 'Check the offer in Games before retrying.'
    : undefined;
  const showClaimDone =
    !claimActive &&
    !claimState.paused &&
    (claimState?.lastTotal ?? 0) > 0 &&
    claimState?.finishedAt != null &&
    claimState.finishedAt !== dismissedClaimAt;

  const onTabsKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      const idx = TABS.findIndex((t) => t.id === tab);
      let next = idx;
      const delta=document.documentElement.dir==='rtl'?-1:1;
      if (e.key === 'ArrowRight') next = (idx + delta + TABS.length) % TABS.length;
      else if (e.key === 'ArrowLeft') next = (idx - delta + TABS.length) % TABS.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = TABS.length - 1;
      else return;
      e.preventDefault();
      const id = TABS[next]!.id;
      setTab(id);
      document.getElementById(`tab-${id}`)?.focus();
    },
    [tab, setTab],
  );

  return (
    <div className="app">
      <div className="top-dock">
        <header className="header">
          <div className="brand-wrap">
            <span className="logo-mark" aria-hidden="true">
              <Icon name="gift" size={20} />
            </span>
            <h1 className="brand">{PRODUCT_NAME}</h1>
            <span className="build-version">v{manifestVersion()}</span>
            {unclaimed > 0 ? <span className="sr-only">{`${unclaimed} unclaimed free games`}</span> : null}
          </div>
          {SUPPORT.enabled && !setup && (
            <a className="donate-link" href={SUPPORT.bmcUrl} target="_blank" rel="noopener noreferrer"
              title="Donate via Buy Me a Coffee" aria-label="Donate via Buy Me a Coffee">
              <Icon name="heart" size={18} /><span>Donate</span>
            </a>
          )}
          <button
            type="button"
            className="icon-btn health-btn"
            onClick={() => setHealthOpen(true)}
            aria-label="Store health"
          >
            <Icon name="shield" size={18} />
            <span>Health</span>
            {problemCount > 0 ? <span className="dot-badge" aria-label={`${problemCount} problems`} /> : null}
          </button>
        </header>
        <nav className="tabs" role="tablist" aria-label="Sections" onKeyDown={onTabsKeyDown}>
          {TABS.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={tab === id}
              aria-controls={tab === id ? `panel-${id}` : undefined}
              tabIndex={tab === id ? 0 : -1}
              className={`tab ${tab === id ? 'tab-active' : ''}`}
              onClick={() => setTab(id)}
            >
              <Icon name={icon} size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

      <main className="panel" tabIndex={0} aria-label="Popup content">
        <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="panel-inner">
          {grantNote ? (
            <div className="banner banner-warn action-note" role="alert">
              <span>{grantNote}</span>
              <button className="icon-btn" aria-label="Dismiss message" onClick={() => setGrantNote(null)}>
                <Icon name="x" size={14} />
              </button>
            </div>
          ) : null}
          {tab === 'games' ? (
            <>
              <section className="hero" aria-label="Check now">
                <button
                  type="button"
                  className="btn btn-primary btn-run"
                  onClick={checkNow}
                  disabled={runState.running || coolingDown}
                >
                  <Icon
                    name={runState.running ? 'spinner' : 'refresh'}
                    size={18}
                    className={runState.running ? 'icon-spin' : undefined}
                  />
                  {runLabel}
                </button>
                {runState.running ? (
                  <div className="progress-row">
                    <div
                      className="progress"
                      role="progressbar"
                      aria-label="Check progress"
                      aria-valuemin={0}
                      aria-valuemax={runState.total ?? 100}
                      aria-valuenow={runState.total ? (runState.done ?? 0) : undefined}
                    >
                      <div className="progress-bar" style={{ width: `${progressPct}%` }} />
                    </div>
                    <button type="button" className="link-btn" onClick={cancelCheck}>
                      Cancel
                    </button>
                  </div>
                ) : null}
                <div className="setup-row">
                  <p className="status hero-sub" role="status" aria-live="polite">{statusText}</p>
                  {setupLink}
                </div>
                <div className="auto-row">
                  <div className="auto-text">
                    <span className="auto-label">Auto-claim</span>
                    <span className="auto-desc">
                      {settings.listOnly
                        ? 'Disabled by List only in Settings'
                        : 'Claim eligible games during scheduled checks'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    disabled={settings.listOnly}
                    checked={autoClaim && !settings.listOnly}
                    onChange={(e) => persistSettings({ ...settings, autoClaim: e.target.checked })}
                    aria-label="Auto-claim"
                  />
                </div>
              </section>

              {pendingClaims.length > 0 ? (
                <section className="banner banner-warn" aria-label="Claim requirements">
                  <div>
                    {queueError && <p role="alert">{queueError}</p>}
                    <p>{pendingBlocks.length ? 'Nothing queued yet. Check the stores below, then try again.' : 'Sign-in detected. Choose check and claim to continue.'}</p>
                    {pendingBlocks.map(({platform: id, reason}) => {
                      const a = ADAPTERS.find((a) => a.id === id)!;
                      return (
                        <div className="queue-actions" key={id}>
                          <span>{a.displayName}: {reason === 'access' ? 'allow access first' : reason === 'signed-out' ? 'sign in first' : 'sign-in not confirmed'}</span>
                          {a.accessGroup && !granted.has(a.accessGroup) ? (
                            <button className="btn btn-small" onClick={() => void grantStore(a)}>
                              {t('allowAccess', 'Allow access')}
                            </button>
                          ) : null}
                          <button
                            className="btn btn-small"
                            onClick={() =>
                              void openStore(a)
                                .catch(() => setGrantNote('Could not open sign-in. Please try again.'))
                            }
                          >
                            Open sign-in
                          </button>
                        </div>
                      );
                    })}
                    <div className="queue-actions">
                      {readyClaims.length > 0 && pendingBlocks.length > 0 && (
                        <button className="btn btn-small" onClick={() => void requestClaims(readyClaims)}>
                          Claim ready games ({readyClaims.length})
                        </button>
                      )}
                      {pendingBlocks.some(b => b.reason === 'unknown') && <p>Unconfirmed sign-ins will be checked on the store’s claim tab.</p>}
                      <button className="btn btn-small" onClick={() => void requestClaims(pendingClaims, true, pendingRequest.retryToken)}>
                        I’ve signed in — check and claim
                      </button>
                      <button
                        className="btn btn-small"
                        onClick={() => {
                          setPendingRequest({ games: [] });
                          setQueueError(null);
                        }}
                      >
                        Cancel request
                      </button>
                    </div>
                  </div>
                </section>
              ) : null}
              {claimActive ? (
                <section className="claim-progress" aria-label="Claim queue">
                  <div
                    className="claim-ring"
                    role="progressbar"
                    aria-label="Claim progress"
                    aria-valuemin={0}
                    aria-valuemax={claimTotal}
                    aria-valuenow={claimDone}
                    aria-valuetext={`${claimDone} of ${claimTotal} processed, ${claimState.skippedCount ?? 0} skipped`}
                  >
                    <svg viewBox="0 0 48 48" className="claim-ring-svg">
                      <circle className="claim-ring-track" cx="24" cy="24" r="20" />
                      <circle
                        className="claim-ring-fill"
                        cx="24"
                        cy="24"
                        r="20"
                        style={{
                          strokeDasharray: claimRingC,
                          strokeDashoffset: claimRingC * (1 - claimFraction),
                        }}
                      />
                    </svg>
                    <span className="claim-ring-pct">{claimPct}%</span>
                  </div>
                  <div className="claim-progress-body">
                    <div className="claim-progress-head">
                      <Icon
                        name={claimState.paused ? 'alert' : 'spinner'}
                        size={14}
                        className={claimState.paused ? undefined : 'icon-spin'}
                      />
                      <span className="claim-progress-title">
                        {claimState.certificationPending ? 'Your turn' : claimState.paused ? 'Paused' : 'Processing'} {claimIndex} of {claimTotal}
                      </span>
                      {claimState?.currentPlatform ? (
                        <span className="claim-store-tag">{PLATFORM_LABELS[claimState.currentPlatform]}</span>
                      ) : null}
                    </div>
                    <div className="claim-current">
                      <p className="claim-progress-now" aria-live="polite" title={claimState.current ?? undefined}>
                        {claimState.current ?? 'Opening the next claim tab...'}
                      </p>
                      {claimState.skipToken && (
                        <button type="button" className="queue-skip" disabled={!!skipping}
                          aria-label={claimState.current ? `Skip current game: ${claimState.current}` : 'Skip current game'}
                          aria-describedby={claimState.skipInFlight ? 'skip-note' : undefined}
                          onClick={() => void skipGame(claimState.skipToken!)}>
                          {skipping === claimState.skipToken ? 'Skipping…' : 'Skip'}
                        </button>
                      )}
                    </div>
                    {claimState.skipInFlight && claimState.skipToken && (
                      <p className="skip-note" id="skip-note">Skip can’t undo a claim already sent to the store.</p>
                    )}
                    <div className="claim-queue">
                      <span className="claim-queue-label" aria-live="polite">
                        In queue ({claimQueued.length}){claimState.skippedCount ? ` · ${claimState.skippedCount} skipped` : ''}
                      </span>
                      {claimQueued.length > 0 ? (
                        <ul className="claim-queue-list">
                          {claimQueued.map((item, i) => (
                            <li key={item.skipToken ?? `${item.platform}:${i}`} className="claim-queue-item">
                              <span className="queue-game">
                                <span className="claim-queue-title" title={item.title}>{item.title}</span>
                                <span className="claim-queue-store">{PLATFORM_LABELS[item.platform]}</span>
                              </span>
                              {item.skipToken && (
                                <button type="button" className="queue-skip" disabled={!!skipping}
                                  aria-label={`Skip ${item.title} on ${PLATFORM_LABELS[item.platform]}`}
                                  onClick={() => void skipGame(item.skipToken!)}>
                                  {skipping === item.skipToken ? 'Skipping…' : 'Skip'}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="claim-queue-empty">No other games waiting.</p>
                      )}
                    </div>
                  </div>
                </section>
              ) : null}
              {claimActive ||
              claimState.paused ||
              (claimState.retryAt ?? 0) > nowTick ||
              (queueError && !pendingClaims.length) ||
              claimState.results?.length ? (
                <section className="banner banner-info" aria-label="Claim queue controls">
                  <div>
                    <p role="status">
                      {queueError ??
                        claimState.reason ??
                        (claimActive ? 'Claims are queued one at a time.' : 'Queue idle.')}
                    </p>
                    {(claimState.retryAt ?? 0) > nowTick ? (
                      <p>Next attempt after {new Date(claimState.retryAt!).toLocaleTimeString()}.</p>
                    ) : null}
                    <div className="queue-actions">
                      {claimState.phase === 'human' ? (
                        <button
                          className="btn btn-small btn-primary"
                          onClick={() => void queueRequest('queueControl', { action: 'continue' })}
                        >
                          {claimState.certificationPending ? 'Check ownership' : 'Continue on tab'}
                        </button>
                      ) : null}
                      {(claimActive || claimState.paused) &&
                      !['human', 'review', 'closing'].includes(claimState.phase ?? '') ? (
                        <button
                          className="btn btn-small"
                          onClick={() =>
                            void queueRequest('queueControl', { action: claimState.paused ? 'resume' : 'pause' })
                          }
                        >
                          {claimState.paused ? 'Resume' : 'Pause'}
                        </button>
                      ) : null}
                      {claimActive ? (
                        <button
                          className="btn btn-small"
                          onClick={() => void queueRequest('queueControl', { action: 'cancel' })}
                        >
                          Cancel queue
                        </button>
                      ) : null}
                      {claimState.showTaskToken && (
                        <button type="button" className="btn btn-small"
                          onClick={() => void queueRequest('queueControl', { action: 'show', token: claimState.showTaskToken })}>
                          Show task tab
                        </button>
                      )}
                      {claimState.paused || queueError ? (
                        <button
                          className="btn btn-small"
                          onClick={() => void queueRequest('queueControl', { action: 'recover' })}
                        >
                          Recover
                        </button>
                      ) : null}
                      {['review', 'closing', 'human'].includes(claimState.phase ?? '') ? (
                        <button
                          className="btn btn-small"
                          onClick={() => void queueRequest('queueControl', { action: 'close' })}
                        >
                          Close task tab
                        </button>
                      ) : null}
                    </div>
                    {claimState.results?.length ? (
                      <details className="queue-results" open={claimState.paused || undefined}>
                        <summary>Recent results ({claimState.results.length})</summary>
                        {claimState.results.map((result) => (
                          <p key={result.id}>
                            {result.title} · {result.skipped ? 'Skipped' : result.result === 'wheel-reward' ? 'Prize confirmed' : result.result === 'wheel-skipped' ? 'No free spin' : result.result === 'already-owned' ? 'Already claimed' : result.result === 'claimed' ? 'Claimed' : isOfferStop(result.result) ? 'Needs review' : result.result}
                            {result.detail ? <span> — {result.detail}</span> : null}
                            {result.id.startsWith('redeem:') && ['failed', 'unconfirmed', 'cancelled'].includes(result.result) ? (
                              <button
                                className="btn btn-small"
                                onClick={() => void queueRequest('retryClaim', { id: result.id })}
                              >
                                Retry after checking library
                              </button>
                            ) : null}
                          </p>
                        ))}
                      </details>
                    ) : null}
                  </div>
                </section>
              ) : null}
              {showClaimDone ? (
                <div className={`banner ${reviewMessage ? 'banner-warn' : 'banner-info'} claim-done`} role="status">
                  {!reviewMessage && <Icon name="check" size={14} />}
                  <span className="claim-done-text">
                    {reviewMessage ? reviewMessage : claimState.skippedCount
                      ? `Queue finished. ${claimState.skippedCount} skipped. Review recent results.`
                      : claimState.lastTotal === 1 && claimState.results?.[0]?.id.startsWith('redeem:') && claimState.results[0].result==='claimed'
                      ? 'Code redemption confirmed by the store.'
                      : claimState.lastTotal === 1 && claimState.results?.[0]?.result === 'already-owned'
                      ? 'Already claimed. See Library for details.'
                      : claimState.lastTotal === 1 && claimState.results?.[0]?.result === 'claimed'
                        ? 'Claim confirmed. See Library for details.'
                        : 'Queue finished. Review recent results.'}
                  </span>
                  {!reviewMessage && !(claimState.lastTotal === 1 && !['claimed', 'already-owned'].includes(lastResult?.result ?? '')) && (
                    <button type="button" className="btn btn-small btn-primary" onClick={() => setTab('library')}>
                      Open Library
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn claim-done-close"
                    onClick={() => setDismissedClaimAt(claimState?.finishedAt ?? null)}
                    aria-label="Dismiss claim result"
                  >
                    <Icon name="x" size={12} />
                  </button>
                </div>
              ) : null}

              <SupportPrompt totalClaimed={totalClaimed} prompt={supportPrompt} onUpdate={updateSupportPrompt} />
              {lastCheckSummary && !runState.running && !lastRun ? (
                <div className="banner banner-info" role="status">
                  <Icon name="check" size={14} />
                  <span>{lastCheckSummary}</span>
                </div>
              ) : null}
              <div className="store-strip" role="group" aria-label="Store status">
                {ADAPTERS.map((adapter) => {
                  const result = (runState.running ? runState.results?.[adapter.id] : undefined) ?? lastCheckResults?.[adapter.id];
                  const status = result?.status ?? 'unknown';
                  const isGranting = granting === adapter.id;
                  const accessGranted = adapter.accessGroup === null || granted.has(adapter.accessGroup);
                  // Old scan said "access needed", but the user has since granted it.
                  const justGranted = status === 'access-needed' && accessGranted;
                  const signedInSinceCheck = status === 'signed-out' && loginState[adapter.id] === true;
                  const shownStatus = !accessGranted
                    ? 'access-needed'
                    : signedInSinceCheck || justGranted
                      ? 'granted'
                      : status;
                  const needsTab = shownStatus === 'tab-needed' ||
                    (adapter.id === 'primegaming' && health.primegaming?.status === 'tab-needed');
                  const active = storeFilter === adapter.id;
                  return (
                    <div
                      key={adapter.id}
                      className={`store-chip ${active ? 'store-chip-active' : ''}`}
                      data-status={shownStatus}
                      data-store={adapter.id}
                      data-login={
                        loginState[adapter.id] === true ? 'in' : loginState[adapter.id] === false ? 'out' : 'unknown'
                      }
                    >
                      <span className="chip-head">
                        <span className="chip-dot" aria-hidden="true" />
                        <button
                          type="button"
                          className="chip-name"
                          aria-pressed={active}
                          onClick={() => setStoreFilter(active ? 'all' : adapter.id)}
                        >
                          {adapter.displayName}
                        </button>
                      </span>
                      <span className="chip-result">
                        {isGranting
                          ? 'Granting...'
                          : !accessGranted
                            ? 'Access needed'
                            : signedInSinceCheck
                              ? 'Signed in'
                              : justGranted
                                ? 'Access granted'
                                : stripLabel(result)}
                      </span>
                      {!accessGranted ? (
                        <button type="button" className="chip-grant" disabled={isGranting}
                          onClick={() => void grantStore(adapter)}
                          aria-label={`Grant access to ${adapter.displayName}`} aria-busy={isGranting}>
                          {isGranting ? 'Wait...' : 'Grant'}
                        </button>
                      ) : (
                        <>
                          {loginState[adapter.id] === true && !signedInSinceCheck &&
                            <span className="chip-session">Signed in</span>}
                          {(needsTab || loginState[adapter.id] !== true) && (
                            <a className="chip-grant" href={adapter.loginUrl} onClick={e => reuseStorePage(e, adapter)}
                              target="_blank" rel="noopener noreferrer" aria-label={`Open ${adapter.displayName} to sign in`}>
                              {needsTab ? (adapter.id === 'primegaming' ? 'Claim Games' : 'Open store') :
                                loginState[adapter.id] === false || shownStatus === 'signed-out' ? 'Log in' : 'Open & sign in'}
                            </a>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <PendingRedemptions
                granted={granted}
                onAllow={async (group) => {
                  try {
                    const allowed = await browser.permissions.request({ origins: [...ACCESS_GROUP_ORIGINS[group]] });
                    if (!allowed) {
                      setGrantNote('Access was declined. Your code is still saved.');
                      return;
                    }
                    await sendQueueMessage({ target: 'background', action: 'syncPermissions' });
                    refreshGranted();
                    setGrantNote('Access granted. Check your library before retrying the code.');
                  } catch {
                    setGrantNote('Could not enable redemption. Your code is still saved.');
                  }
                }}
                items={pendingRedemptions}
                onRetry={retryPending}
                onDismiss={dismissPending}
              />
              <GamesList
                state={state}
                listOnly={settings.listOnly}
                now={nowTick}
                showCovers={showCovers}
                filter={storeFilter}
                onFilter={setStoreFilter}
                onHiddenChange={hiddenGames => persistSettings({...settings,hiddenGames})}
                onOpen={openGame}
                onClaim={claimGame}
                onClaimAll={claimAll}
                onRetry={(game, token) => void requestClaims([game], false, token)}
              />
            </>
          ) : null}
          {tab === 'library' ? (
            <LibraryList items={library} now={nowTick} showCovers={showCovers} onOpen={openGame} />
          ) : null}
          {tab === 'settings' ? (
            <>
            {setupLink}
            {setup && ADAPTERS.some(a => !enabled[a.id] || (a.accessGroup && !granted.has(a.accessGroup))) && (
              <div className="setup-all">
                <button type="button" className="btn btn-primary" onClick={() => void allowAll()} disabled={allowing}>
                  {allowing ? 'Waiting for permission…' : 'Allow all nine stores'}
                </button>
                <p className="hint">{settings.autoClaim && !settings.listOnly
                  ? 'Auto-claim is on. Newly enabled stores can participate in scheduled claims.'
                  : 'Or use the switches below to choose individual stores.'}</p>
              </div>
            )}
            <Settings
              adapters={ADAPTERS}
              settings={settings}
              enabled={enabled}
              loginState={loginState}
              granted={granted}
              onChangeSettings={persistSettings}
              onPatchSettings={patchSettings}
              onCheckLogin={refreshLogin}
              checkingLogin={loginChecking}
              loginFeedback={loginFeedback && loginState[loginFeedback.platform] !== true ? loginFeedback : null}
              onToggleStore={(adapter, on) =>
                void toggleStore(adapter, on).catch(() => setGrantNote('Could not change the store. Please try again.'))
              }
              onToggleNotifications={(on) =>
                void toggleNotifications(on).catch(() =>
                  setGrantNote('Could not update notifications. Please try again.'),
                )
              }
              onGrantStore={grantStore}
            />
            </>
          ) : null}
          {tab === 'activity' ? (
            <ActivityLog log={activityLog} onClear={clearActivity} onCopyReport={copyReport} now={nowTick} />
          ) : null}
        </div>
      </main>

      {healthOpen ? (
        <HealthDialog
          adapters={ADAPTERS}
          health={health}
          loginState={loginState}
          listOnly={settings.listOnly}
          onClose={() => setHealthOpen(false)}
          onRetry={retryStore}
          onCopyReport={copyReport}
          report={reportText}
          now={nowTick}
        />
      ) : null}

      <Footer />
    </div>
  );
}
