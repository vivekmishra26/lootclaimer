import type { StoreAdapter } from '@/core/adapter';
import { FREQUENCIES, type Frequency } from '@/core/constants';
import type { Settings as SettingsType, StorageSchema } from '@/core/storage';
import type { PlatformId } from '@/core/types';
import { PRODUCT_NAME } from '@/config/brand';
import { CHANGELOG_URL, ISSUES_URL, PRIVACY_URL, RELEASES_URL, REPO_URL } from '@/config/links';
import { manifestVersion } from '@/core/version';
import { t } from '@/core/i18n';

interface SettingsProps {
  adapters: StoreAdapter[];
  settings: SettingsType;
  enabled: StorageSchema['enabled'];
  loginState: StorageSchema['loginState'];
  onChangeSettings: (next: SettingsType) => void;
  onToggleStore: (adapter: StoreAdapter, on: boolean, withWheel?: boolean) => void;
  onToggleNotifications: (on: boolean) => void;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function hourLabel(h: number): string {
  const suffix = h < 12 ? 'AM' : 'PM';
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${suffix}`;
}

function loginText(value: boolean | null | undefined): string {
  if (value === true) return 'Signed in';
  if (value === false) return 'Signed out';
  return 'Login unknown';
}

export function Settings({
  adapters,
  settings,
  enabled,
  loginState,
  onChangeSettings,
  onToggleStore,
  onToggleNotifications,
}: SettingsProps) {
  const set = (patch: Partial<SettingsType>) => onChangeSettings({ ...settings, ...patch });
  const setExtra = (patch: Partial<SettingsType['extras']>) =>
    onChangeSettings({ ...settings, extras: { ...settings.extras, ...patch } });

  return (
    <section className="settings" aria-label="Settings">
      <div className="setting-group">
        <h2 className="section-title">Stores</h2>
        {adapters.map((adapter) => {
          const on = Boolean(enabled[adapter.id]);
          return (
            <div className="store-row" key={adapter.id}>
              <div className="store-main">
                <label className="switch-row">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={on}
                    onChange={(e) => onToggleStore(adapter, e.target.checked)}
                    aria-label={`Turn ${adapter.displayName} ${on ? 'off' : 'on'}`}
                  />
                  <span className="store-name">{adapter.displayName}</span>
                </label>
                <span className={`login login-${loginState[adapter.id] === true ? 'in' : loginState[adapter.id] === false ? 'out' : 'unknown'}`}>
                  {loginText(loginState[adapter.id])}
                </span>
              </div>
              <div className="store-links">
                <a href={adapter.loginUrl} target="_blank" rel="noreferrer" className="link">
                  Log in
                </a>
              </div>
              {adapter.id === 'epic' && on ? (
                <div className="store-extras">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={settings.extras.epicMobile}
                      onChange={(e) => setExtra({ epicMobile: e.target.checked })}
                    />
                    Include mobile giveaways
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={settings.extras.epicSales}
                      onChange={(e) => setExtra({ epicSales: e.target.checked })}
                    />
                    Include 100% off sales
                  </label>
                </div>
              ) : null}
              {adapter.id === 'indiegala' && on ? (
                <div className="store-extras">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={settings.extras.indiegalaWheel}
                      onChange={(e) => onToggleStore(adapter, true, e.target.checked)}
                    />
                    Spin the daily wheel
                  </label>
                </div>
              ) : null}
              {adapter.id === 'primegaming' && on ? (
                <div className="store-extras">
                  <p className="extras-title">Redeem codes on</p>
                  {(
                    [
                      ['gog', 'GOG'],
                      ['microsoft', 'Microsoft Store'],
                      ['legacyGames', 'Legacy Games'],
                      ['epic', 'Epic Games'],
                      ['amazon', 'Amazon Games'],
                    ] as const
                  ).map(([key, label]) => (
                    <label className="check-row" key={key}>
                      <input
                        type="checkbox"
                        checked={settings.extras.primeTargets[key]}
                        onChange={(e) =>
                          setExtra({ primeTargets: { ...settings.extras.primeTargets, [key]: e.target.checked } })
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
        <label className="field">
          <span>Check for free games</span>
          <select
            value={settings.frequency}
            onChange={(e) => set({ frequency: e.target.value as Frequency })}
            aria-label="Check frequency"
          >
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {f === 'hourly' ? 'Every hour' : f === 'daily' ? 'Once a day' : `Every ${f.replace('h', ' hours')}`}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Preferred hour</span>
          <select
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
        <h2 className="section-title">Claiming</h2>
        <label className="check-row">
          <input type="checkbox" checked={settings.listOnly} onChange={(e) => set({ listOnly: e.target.checked })} />
          List only (never claim automatically)
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.notifyNewGames}
            onChange={(e) => onToggleNotifications(e.target.checked)}
          />
          Notify me about new free games
        </label>
      </div>

      <div className="setting-group">
        <h2 className="section-title">Skip rules</h2>
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.skipMature}
            onChange={(e) => set({ skipMature: e.target.checked })}
          />
          Skip mature content
        </label>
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

      <div className="setting-group about">
        <h2 className="section-title">{t('aboutTitle', 'About')}</h2>
        <p className="about-line">
          <strong>{PRODUCT_NAME}</strong> <span className="about-version">v{manifestVersion()}</span>
          <span className="about-license">MIT License</span>
        </p>
        <nav className="about-links" aria-label="Project links">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="link">Source code</a>
          <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer" className="link">Issues</a>
          <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" className="link">Releases</a>
          <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="link">Privacy policy</a>
          <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer" className="link">Changelog</a>
        </nav>
        <p className="about-disclaimer">
          {t(
            'disclaimer',
            'LootClaimer is unofficial and not affiliated with any store. Automated claiming may be restricted by store terms. No data leaves your browser.',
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
