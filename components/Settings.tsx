import { reuseStorePage } from '@/core/openStore';
import { browseUrl } from '@/adapters/epic/browse';
import type { StoreAdapter } from '@/core/adapter';
import { FREQUENCIES, type Frequency } from '@/core/constants';
import type { Settings as SettingsType, StorageSchema } from '@/core/storage';
import type { AccessGroupId, PlatformId } from '@/core/types';
import { PRODUCT_NAME } from '@/config/brand';
import { CHANGELOG_URL, ISSUES_URL, PRIVACY_URL, RELEASES_URL, REPO_URL } from '@/config/links';
import { manifestVersion } from '@/core/version';
import { t } from '@/core/i18n';

interface SettingsProps {
  adapters: StoreAdapter[];
  settings: SettingsType;
  enabled: StorageSchema['enabled'];
  loginState: StorageSchema['loginState'];
  granted?: ReadonlySet<AccessGroupId>;
  onChangeSettings: (next: SettingsType) => void;
  onPatchSettings?: (patch: Partial<SettingsType>) => void;
  onToggleStore: (adapter: StoreAdapter, on: boolean) => void;
  onToggleNotifications: (on: boolean) => void;
  onGrantStore?: (adapter: StoreAdapter) => void;
  onCheckLogin?: (platform: PlatformId) => void;
  checkingLogin?: PlatformId | null;
  loginFeedback?: { platform: PlatformId; message: string } | null;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

const STORE_DESCRIPTIONS: Record<PlatformId, string> = {
  epic: 'Weekly free games',
  steam: 'Free-to-keep weekends and promotions',
  gog: 'Free game giveaways',
  indiegala: 'Freebies and daily giveaways',
  primegaming: 'Games with Prime and Luna free offers',
  itch: 'Free games on itch.io',
  fanatical: 'Steam key giveaways',
  ubisoft: 'Free-to-keep PC offers · US catalog',
  fab: 'Limited-time free assets · Choose your license on Fab',
};

function hourLabel(h: number): string {
  const suffix = h < 12 ? 'AM' : 'PM';
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${suffix}`;
}

export function Settings({
  adapters,
  settings,
  enabled,
  loginState,
  granted,
  onChangeSettings,
  onPatchSettings,
  onToggleStore,
  onToggleNotifications,
  onGrantStore,
  onCheckLogin,
  checkingLogin,
  loginFeedback,
}: SettingsProps) {
  const set = (patch: Partial<SettingsType>) =>
    onPatchSettings ? onPatchSettings(patch) : onChangeSettings({ ...settings, ...patch });
  const setExtra = (patch: Partial<SettingsType['extras']>) =>
    onPatchSettings
      ? onPatchSettings({ extras: { ...patch } as SettingsType['extras'] })
      : onChangeSettings({ ...settings, extras: { ...settings.extras, ...patch } });

  return (
    <section className="settings" aria-label="Settings">
      <div className="setting-group">
        <h2 className="section-title">Stores</h2>
        {adapters.map((adapter) => {
          const on = Boolean(enabled[adapter.id]);
          const auto = on && settings.storeAutoClaim?.[adapter.id] !== false;
          const hasAccess = adapter.accessGroup === null || Boolean(granted?.has(adapter.accessGroup));
          const login = hasAccess ? loginState[adapter.id] : null;
          return (
            <div className="store-row" key={adapter.id}>
              <div className="store-main">
                <div>
                  <div className="store-name">{adapter.displayName}</div>
                  <div className="store-desc">{STORE_DESCRIPTIONS[adapter.id]}</div>
                </div>
                <label className="switch-row">
                  <span>{on ? 'Enabled' : 'Disabled'}</span>
                  <input
                    type="checkbox"
                    className="switch"
                    role="switch"
                    checked={on}
                    aria-label={`Enable ${adapter.displayName}`}
                    onChange={(e) => onToggleStore(adapter, e.target.checked)}
                  />
                </label>
              </div>
              {on ? (
                <div className="store-controls">
                  {adapter.claimMode === 'manual' || adapter.id === 'gog' ? (
                    <span className="manual-method">Claim on {adapter.displayName}</span>
                  ) : <label className="switch-row">
                    <input
                      type="checkbox"
                      role="switch"
                      className="switch"
                      checked={auto}
                      onChange={(e) => {
                        const next = e.target.checked;
                        if (onPatchSettings) {
                          onPatchSettings({ storeAutoClaim: { [adapter.id]: next } });
                        } else {
                          onChangeSettings({
                            ...settings,
                            storeAutoClaim: { ...settings.storeAutoClaim, [adapter.id]: next },
                          });
                        }
                      }}
                      aria-label={`Claim automatically for ${adapter.displayName}`}
                    />
                    <span>Claim automatically</span>
                  </label>}
                  <div className="store-links">
                    {adapter.accessGroup !== null ? (
                      hasAccess ? (
                        <span className="access access-ok">Access granted</span>
                      ) : (
                        <>
                          <span className="access access-needed">Access needed</span>
                          {onGrantStore ? (
                            <button
                              type="button"
                              className="btn btn-small"
                              onClick={() => onGrantStore(adapter)}
                              aria-label={`Grant access to ${adapter.displayName}`}
                            >
                              Grant
                            </button>
                          ) : null}
                        </>
                      )
                    ) : null}
                    {hasAccess && onCheckLogin ? (
                      <button
                        type="button"
                        className="btn btn-small"
                        aria-label={`Check sign-in for ${adapter.displayName}`}
                        disabled={checkingLogin != null}
                        onClick={() => onCheckLogin(adapter.id)}
                      >
                        {checkingLogin === adapter.id ? 'Checking…' : 'Check sign-in'}
                      </button>
                    ) : null}
                    <a
                      href={adapter.loginUrl} onClick={e => reuseStorePage(e, adapter)}
                      target="_blank"
                      rel="noreferrer"
                      className={`login login-${login === true ? 'in' : login === false ? 'out' : 'unknown'}`}
                      title={login === true
                          ? `Signed in to ${adapter.displayName}`
                          : login === false
                            ? `Signed out of ${adapter.displayName}`
                            : `Sign-in status for ${adapter.displayName} is not checked yet`
                      }
                      aria-label={
                        login === true
                          ? `Signed in to ${adapter.displayName}`
                          : login === false
                            ? `Log in to ${adapter.displayName}`
                            : hasAccess ? `Open ${adapter.displayName} to sign in` : `Open ${adapter.displayName}`
                      }
                    >
                      {login === true ? 'Signed in' : login === false ? 'Log in' : hasAccess ? 'Open & sign in' : 'Open store'}
                    </a>
                  </div>
                </div>
              ) : null}
              {on && loginFeedback?.platform === adapter.id && (
                <p className="hint login-feedback" role="status">{loginFeedback.message}</p>
              )}
              {on && adapter.id === 'ubisoft' && login !== true && loginFeedback?.platform !== 'ubisoft' &&
                <p className="hint">Check the account icon on the Ubisoft Store page. Public offers sync without sign-in.</p>}
              {on && adapter.id === 'fanatical' && <p className="hint">Keep the English homepage open while checking for giveaways.</p>}
              {on && adapter.id === 'primegaming' && <p className="hint">For offer sync, open <a href={adapter.loginUrl} onClick={e => reuseStorePage(e, adapter)} target="_blank" rel="noreferrer">Claim Games</a> and let the cards load.</p>}
              {adapter.id === 'itch' && on && login !== true && (
                <p className="hint">Use Log in on the itch.io games page. Leave verification open without refreshing. After signing in, choose Check sign-in here.</p>
              )}
              {adapter.id === 'fab' && on && login !== true && (
                <p className="hint">Sign in through Epic and return to Fab. When the account menu appears, choose Check sign-in here.</p>
              )}
              {adapter.id === 'fab' && on && (
                <p className="hint">
                  Only a free Add to library action can run automatically. Choose any required license
                  yourself on Fab, then return to Games.
                </p>
              )}
              {adapter.id === 'indiegala' && on && (
                <div className="store-extras">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={settings.extras.indiegalaWheel}
                      onChange={(e) => setExtra({ indiegalaWheel: e.target.checked })}
                    />
                    Check the daily wheel
                  </label>
                  <p className="hint">
                    With automatic claims on, spin once a day only when IndieGala confirms it’s free. Steam
                    keys appear in Games for activation.
                  </p>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={!!settings.extras.steamKeys}
                      onChange={(e) => setExtra({ steamKeys: e.target.checked })}
                    />
                    Queue Steam keys from wheel prizes
                  </label>
                  <p className="hint">
                    Review Steam’s terms yourself. After checking the agreement on Steam, use Continue on tab
                    in Games.
                  </p>
                  <a href="https://www.indiegala.com/" target="_blank" rel="noopener noreferrer">
                    Open IndieGala
                  </a>
                </div>
              )}
              {adapter.id === 'epic' && on && (
                <div className="store-extras">
                  {adapter.extraFlags?.map(({ path, label }) => (
                    <label className="check-row" key={path}>
                      <input
                        type="checkbox"
                        checked={settings.extras[path]}
                        onChange={(event) => setExtra({ [path]: event.target.checked })}
                      />
                      {label}
                    </label>
                  ))}
                  <p className="hint">
                    Availability depends on your device and region. If Epic blocks a scan, open a listing here
                    and check again.
                  </p>
                  <div className="store-links">
                    {(['PC', 'Android', 'iOS'] as const).map((channel) => (
                      <a
                        key={channel}
                        className="btn btn-small"
                        href={browseUrl(channel)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {channel}
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {adapter.id === 'primegaming' && on ? (
                <div className="store-extras">
                  <p className="extras-title">Redeem codes on</p>
                  {(
                    [
                      ['epic', 'Epic Games'],
                      ['amazon', 'Amazon Games'],
                      ['gog', 'GOG'],
                      ['microsoft', 'Microsoft Store'],
                      ['legacyGames', 'Legacy Games'],
                    ] as const
                  ).map(([key, label]) => (
                    <label className="check-row" key={key}>
                      <input
                        type="checkbox"
                        checked={settings.extras.primeTargets[key]}
                        onChange={(e) =>
                          onPatchSettings
                            ? onPatchSettings({
                                extras: { primeTargets: { [key]: e.target.checked } } as SettingsType['extras'],
                              })
                            : setExtra({
                                primeTargets: { ...settings.extras.primeTargets, [key]: e.target.checked },
                              })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {adapters.length === 0 ? <p className="hint">No stores are installed.</p> : null}
      </div>

      <div className="setting-group">
        <h2 className="section-title">Schedule</h2>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.autoClaim && !settings.listOnly}
            disabled={settings.listOnly}
            onChange={(e) => set({ autoClaim: e.target.checked })}
          />
          Auto-claim on scheduled checks
        </label>
        <p className="hint">
          Scheduled checks use enabled stores. Automatic claims also require the store’s Claim automatically
          switch.
        </p>
        <label className="field">
          <span>Check for free games</span>
          <select
            value={settings.frequency}
            onChange={(e) => set({ frequency: e.target.value as Frequency })}
            aria-label="Check frequency"
          >
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {f === 'hourly'
                  ? 'Every hour'
                  : f === 'daily'
                    ? 'Once a day'
                    : `Every ${f.replace('h', ' hours')}`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Preferred hour (daily only)</span>
          <select
            disabled={settings.frequency !== 'daily'}
            value={settings.claimHour}
            onChange={(e) => set({ claimHour: Number(e.target.value) })}
            aria-label="Preferred hour"
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="setting-group">
        <h2 className="section-title">Safety</h2>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.listOnly}
            onChange={(e) => set({ listOnly: e.target.checked })}
          />
          List only (never claim automatically)
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.skipMature}
            onChange={(e) => set({ skipMature: e.target.checked })}
          />
          Skip mature content
        </label>
        <label className="check-row">
          <input type="checkbox" checked={!!settings.skipSteamAI} onChange={e=>set({skipSteamAI:e.target.checked})}/>
          Skip Steam games with an AI disclosure
        </label>
        {settings.skipSteamAI && <p className="hint">Scan again to check Steam product pages. Unreadable pages stay excluded.</p>}
        <details className="steam-tags">
          <summary>Skip Steam tags ({settings.skipSteamTags?.length ?? 0})</summary>
          <div>{Object.entries({'19':'Action','21':'Adventure','122':'RPG','1667':'Horror','1662':'Survival','597':'Casual','1664':'Puzzle','3859':'Multiplayer','9':'Strategy','492':'Indie','4182':'Singleplayer','599':'Simulation'}).map(([id,label])=>
            <label key={id} className="check-row"><input type="checkbox" checked={settings.skipSteamTags?.includes(id)??false} onChange={e=>{
              const ids=new Set(settings.skipSteamTags);
              if(e.target.checked)ids.add(id);else ids.delete(id);
              set({skipSteamTags:[...ids]});
            }}/>{label}</label>)}</div>
          <button className="link-btn" onClick={()=>set({skipSteamTags:[]})}>Clear tags</button>
        </details>
        <label className="field">
          <span>Skip Steam games below review score (%)</span>
          <input
            type="number"
            min={0}
            max={100}
            inputMode="numeric"
            placeholder="Off"
            value={settings.steamReviewThreshold ?? ''}
            onChange={(e) => {
              const raw = e.target.value.trim();
              if (raw === '') return set({ steamReviewThreshold: null });
              const n = Math.max(0, Math.min(100, Math.round(Number(raw))));
              if (Number.isFinite(n)) set({ steamReviewThreshold: n });
            }}
            aria-label="Steam review score threshold"
          />
        </label>
      </div>

      <div className="setting-group">
        <h2 className="section-title">Appearance</h2>
        <label className="field">
          <span>Theme</span>
          <select
            value={settings.theme ?? 'system'}
            onChange={(e) => set({ theme: e.target.value as SettingsType['theme'] })}
            aria-label="Theme"
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.showCovers !== false}
            onChange={(e) => set({ showCovers: e.target.checked })}
          />
          Show cover images
        </label>
        <p className="hint">
          Covers load from the store image hosts. With this off, the popup makes no image requests.
        </p>
      </div>

      <div className="setting-group">
        <h2 className="section-title">Notifications</h2>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.notifyNewGames}
            onChange={(e) => onToggleNotifications(e.target.checked)}
          />
          Notify me after a check with new free games
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            disabled={!settings.notifyNewGames}
            checked={settings.notifyNewGames && !!settings.expiryReminder}
            onChange={(e) => set({ expiryReminder: e.target.checked })}
          />
          Remind me when offers have six hours left
        </label>
        <p className="hint">
          Enable notifications above first. Reminders skip hidden and owned items, and offers without a known
          end time.
        </p>
      </div>

      <div className="setting-group about">
        <h2 className="section-title">{t('aboutTitle', 'About')}</h2>
        <p className="about-line">
          <strong>{PRODUCT_NAME}</strong> <span className="about-version">v{manifestVersion()}</span>
          <span className="about-license">MIT License</span>
        </p>
        <nav className="about-links" aria-label="Project links">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="link">
            Source code
          </a>
          <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className="link">
            Issues
          </a>
          <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" className="link">
            Releases
          </a>
          <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="link">
            Privacy policy
          </a>
          <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer" className="link">
            Changelog
          </a>
        </nav>
        <p className="about-disclaimer">
          {t(
            'disclaimer',
            'LootClaimer is unofficial and not affiliated with any store. Some stores restrict automated claims. Store requests go directly to those stores.',
          )}
        </p>
      </div>
    </section>
  );
}

export function enabledStoreIds(enabled: StorageSchema['enabled']): PlatformId[] {
  return Object.entries(enabled)
    .filter(([, v]) => v)
    .map(([k]) => k as PlatformId);
}
