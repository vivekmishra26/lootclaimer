import { useCallback, useMemo, useState } from 'react';
import { browser } from 'wxt/browser';
import { PRODUCT_NAME } from '@/config/brand';
import { ADAPTERS } from '@/core/registry';
import {
  createDefaults,
  getValue,
  setValue,
  type PendingRedemption,
  type Settings as SettingsType,
  type StorageSchema,
} from '@/core/storage';
import { useStorageValue } from '@/hooks/useStorageValue';
import { unclaimedCount } from '@/core/gameView';
import { buildProblemReport } from '@/core/problemReport';
import { clearLog } from '@/core/log';
import { sendMessage } from '@/core/messaging';
import { hasAccessFor, markPendingPermission, setStoreEnabled } from '@/core/permissions';
import { requestNotificationPermission, seedSeenGames } from '@/core/notify';
import type { StoreAdapter } from '@/core/adapter';
import type { FreeGame, PlatformId } from '@/core/types';
import { GamesList } from '@/components/GamesList.tsx';
import { Settings } from '@/components/Settings.tsx';
import { HealthDialog } from '@/components/HealthDialog.tsx';
import { ActivityLog } from '@/components/ActivityLog.tsx';
import { PendingRedemptions } from '@/components/PendingRedemptions.tsx';
import { WelcomeCard } from '@/components/WelcomeCard.tsx';
import { Icon } from '@/components/Icon.tsx';
import { Footer } from '@/components/Footer.tsx';
import { SupportPrompt } from '@/components/SupportPrompt.tsx';
import type { SupportPromptState } from '@/core/supportPrompt';

type TabId = 'games' | 'settings' | 'activity';

export default function App() {
  const defaults = useMemo(() => createDefaults(), []);
  const [settings, setSettingsState] = useStorageValue('settings', defaults.settings);
  const [enabled] = useStorageValue('enabled', defaults.enabled);
  const [games] = useStorageValue('games', defaults.games);
  const [claimed] = useStorageValue('claimed', defaults.claimed);
  const [attempts] = useStorageValue('attempts', defaults.attempts);
  const [unavailable] = useStorageValue('unavailable', defaults.unavailable);
  const [loginState] = useStorageValue('loginState', defaults.loginState);
  const [health] = useStorageValue('health', defaults.health);
  const [lastRun] = useStorageValue('lastRun', defaults.lastRun);
  const [runState] = useStorageValue('runState', defaults.runState);
  const [activityLog, setActivityLog] = useStorageValue('activityLog', defaults.activityLog);
  const [pendingRedemptions, setPendingRedemptions] = useStorageValue('pendingRedemptions', defaults.pendingRedemptions);
  const [welcomeDismissed, setWelcomeDismissed] = useStorageValue('welcomeDismissed', defaults.welcomeDismissed);
  const [totalClaimed] = useStorageValue('totalClaimed', defaults.totalClaimed);
  const [supportPrompt, setSupportPromptState] = useStorageValue('supportPrompt', defaults.supportPrompt);

  const [tab, setTab] = useState<TabId>('games');
  const [healthOpen, setHealthOpen] = useState(false);

  const state: StorageSchema = useMemo(
    () => ({
      ...defaults,
      settings,
      enabled,
      games,
      claimed,
      attempts,
      unavailable,
      loginState,
      health,
      lastRun,
      runState,
      activityLog,
      pendingRedemptions,
      welcomeDismissed,
      totalClaimed,
      supportPrompt,
    }),
    [
      defaults,
      settings,
      enabled,
      games,
      claimed,
      attempts,
      unavailable,
      loginState,
      health,
      lastRun,
      runState,
      activityLog,
      pendingRedemptions,
      welcomeDismissed,
      totalClaimed,
      supportPrompt,
    ],
  );

  const unclaimed = useMemo(() => unclaimedCount(state), [state]);
  const problemCount = useMemo(
    () => Object.values(health).filter((h) => h && h.status !== 'ok').length,
    [health],
  );
  const autoClaim = settings.autoClaim ?? true;

  const persistSettings = useCallback(
    (next: SettingsType) => {
      setSettingsState(next);
      void setValue('settings', next);
    },
    [setSettingsState],
  );

  const runNow = useCallback(() => {
    if (runState.running) return;
    void sendMessage({
      target: 'background',
      action: settings.listOnly ? 'listOnlyNow' : 'claimNow',
    });
  }, [runState.running, settings.listOnly]);

  const toggleStore = useCallback(
    async (adapter: StoreAdapter, on: boolean, withWheel?: boolean) => {
      if (on) {
        if (adapter.accessGroup) await markPendingPermission(adapter.id, adapter.accessGroup);
        const ok = await setStoreEnabled(adapter, true);
        if (!ok) {
          const granted = await hasAccessFor(adapter.accessGroup);
          if (!granted) await setValue('pendingPermission', null);
          return;
        }
        if (adapter.id === 'indiegala' && withWheel !== undefined) {
          const current = await getValue('settings');
          persistSettings({ ...current, extras: { ...current.extras, indiegalaWheel: withWheel } });
        }
      } else {
        await setStoreEnabled(adapter, false);
      }
    },
    [persistSettings],
  );

  const toggleNotifications = useCallback(
    async (on: boolean) => {
      if (on) {
        const granted = await requestNotificationPermission();
        if (!granted) return;
        await seedSeenGames();
      }
      const current = await getValue('settings');
      persistSettings({ ...current, notifyNewGames: on });
    },
    [persistSettings],
  );

  const openGame = useCallback((game: FreeGame) => {
    void browser.tabs.create({ url: game.url });
  }, []);

  const claimGame = useCallback((game: FreeGame) => {
    void sendMessage({ target: 'background', action: 'claimOne', data: { platform: game.platform, gameKey: game.key } });
  }, []);

  const retryStore = useCallback((platform: PlatformId) => {
    void sendMessage({ target: 'background', action: 'retryStore', data: { platform } });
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

  const copyReport = useCallback(async () => {
    const text = reportText;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard can be blocked; the report is still available via the activity log.
      void setValue('activityLog', [
        ...state.activityLog,
        { at: Date.now(), level: 'info', message: 'Problem report could not reach the clipboard.' },
      ]);
    }
  }, [reportText]);

  const updateSupportPrompt = useCallback(
    (next: SupportPromptState) => {
      setSupportPromptState(next);
      void setValue('supportPrompt', next);
    },
    [setSupportPromptState],
  );

  const dismissWelcome = useCallback(() => {
    setWelcomeDismissed(true);
    void setValue('welcomeDismissed', true);
  }, [setWelcomeDismissed]);

  const clearActivity = useCallback(() => {
    setActivityLog([]);
    void clearLog();
  }, [setActivityLog]);

  const retryPending = useCallback(
    (item: PendingRedemption) => {
      void sendMessage({ target: 'background', action: 'retryPending', data: { id: item.id } });
    },
    [],
  );

  const dismissPending = useCallback(
    (item: PendingRedemption) => {
      const next = pendingRedemptions.filter((p) => p.id !== item.id);
      setPendingRedemptions(next);
      void setValue('pendingRedemptions', next);
    },
    [pendingRedemptions, setPendingRedemptions],
  );

  const statusText = runState.running
    ? runState.message ?? 'Working'
    : lastRun
      ? lastRun.message
      : 'Ready';

  const showWelcome = !welcomeDismissed && lastRun === null;

  return (
    <div className="app">
      <header className="header">
        <div className="header-title">
          <h1 className="brand">{PRODUCT_NAME}</h1>
          {unclaimed > 0 ? (
            <span className="badge" aria-label={`${unclaimed} unclaimed free games`}>
              {unclaimed}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="btn btn-small health-btn"
          onClick={() => setHealthOpen(true)}
          aria-label="Store health"
        >
          <Icon name="alert" size={14} />
          Health
          {problemCount > 0 ? <span className="dot-badge" aria-label={`${problemCount} problems`} /> : null}
        </button>
      </header>

      <p className="status" aria-live="polite">
        {statusText}
      </p>

      <div className="controls">
        <label className="switch-row">
          <input
            type="checkbox"
            role="switch"
            checked={autoClaim}
            onChange={(e) => persistSettings({ ...settings, autoClaim: e.target.checked })}
            aria-label="Automatic claiming"
          />
          <span>Auto-claim</span>
        </label>
        <button
          type="button"
          className="btn btn-primary btn-run"
          onClick={runNow}
          disabled={runState.running}
        >
          <Icon name={settings.listOnly ? 'check' : 'gift'} size={15} />
          {runState.running ? 'Working' : settings.listOnly ? 'Check now' : 'Claim now'}
        </button>
      </div>

      {showWelcome ? <WelcomeCard onDismiss={dismissWelcome} /> : null}

      <SupportPrompt totalClaimed={totalClaimed} prompt={supportPrompt} onUpdate={updateSupportPrompt} />

      <nav className="tabs" role="tablist" aria-label="Sections">
        {(
          [
            ['games', 'Games'],
            ['settings', 'Settings'],
            ['activity', 'Activity'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            className={`tab ${tab === id ? 'tab-active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <main>
        <div className="panel" id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'games' ? (
          <>
            <PendingRedemptions items={pendingRedemptions} onRetry={retryPending} onDismiss={dismissPending} />
            <GamesList state={state} listOnly={settings.listOnly} onOpen={openGame} onClaim={claimGame} />
          </>
        ) : null}
        {tab === 'settings' ? (
          <Settings
            adapters={ADAPTERS}
            settings={settings}
            enabled={enabled}
            loginState={loginState}
            onChangeSettings={persistSettings}
            onToggleStore={toggleStore}
            onToggleNotifications={toggleNotifications}
          />
        ) : null}
        {tab === 'activity' ? <ActivityLog log={activityLog} onClear={clearActivity} /> : null}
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
        />
      ) : null}

      <Footer />
    </div>
  );
}
