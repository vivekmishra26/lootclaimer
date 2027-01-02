import { reuseStorePage } from '@/core/openStore';
import { useEffect, useRef, useState } from 'react';
import type { StoreAdapter } from '@/core/adapter';
import type { HealthRecord, StorageSchema } from '@/core/storage';
import type { PlatformId } from '@/core/types';
import { buildProblemIssueUrl } from '@/config/links';
import { t } from '@/core/i18n';
import { Icon } from './Icon.tsx';

interface HealthDialogProps {
  adapters: StoreAdapter[];
  health: StorageSchema['health'];
  loginState: StorageSchema['loginState'];
  listOnly: boolean;
  onClose: () => void;
  onRetry: (platform: PlatformId) => void | Promise<string>;
  onCopyReport: () => Promise<void> | void;
  /** Already-scrubbed diagnostics text. */
  report: string;
  now?: number;
}

function statusLabel(record: HealthRecord | undefined): string {
  if (!record) return 'Not checked yet';
  switch (record.status) {
    case 'ok':
      return record.manualOffers ? 'Offers synced' : 'OK';
    case 'tab-needed':
      return 'Open store tab';
    case 'changed':
      return 'Store page changed';
    case 'network':
      return 'Network problem';
    case 'refused':
      return 'Store refused access';
    case 'auth':
      return 'Sign in needed';
    default:
      return 'Unknown problem';
  }
}

function timeLabel(at: number, now: number): string {
  const diff = Math.max(0, now - at);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

function severity(record: HealthRecord | undefined): number {
  if (!record) return 1;
  return record.status === 'ok' ? 2 : 0;
}

export function HealthDialog({
  adapters,
  health,
  loginState,
  onClose,
  onRetry,
  onCopyReport,
  report,
  now = Date.now(),
}: HealthDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  const [feedback, setFeedback] = useState('');
  const [checking, setChecking] = useState<PlatformId | null>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector('button')?.focus();
    return () => previous?.focus();
  }, []);

  async function copy() {
    try {
      await onCopyReport();
      setFeedback('Copied problem report.');
    } catch {
      setFeedback('Copy failed. Check clipboard access and try again.');
    }
  }

  async function retry(id: PlatformId) {
    setChecking(id);
    setFeedback('Checking store…');
    try {
      setFeedback((await onRetry(id)) || 'Check requested.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Check failed. Try again.');
    } finally {
      setChecking(null);
    }
  }

  const rows = adapters
    .map((adapter, index) => ({ adapter, index }))
    .sort((a, b) => severity(health[a.adapter.id]) - severity(health[b.adapter.id]) || a.index - b.index);
  const okCount = adapters.filter((a) => health[a.id]?.status === 'ok').length;
  const problemCount = adapters.filter((a) => health[a.id] && health[a.id]!.status !== 'ok').length;
  const notChecked = adapters.length - okCount - problemCount;

  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        className="dialog health-dialog"
        ref={dialog}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
          if (event.key !== 'Tab') return;
          const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, a[href]');
          const first = controls[0],
            last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          }
          if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="health-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dialog-header">
          <h2 id="health-title" className="dialog-title">
            Store health
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close health dialog">
            <Icon name="x" />
          </button>
        </header>

        <div className="health-summary" role="status">
          <span className="health-pill health-pill-ok">{okCount} OK</span>
          <span className={`health-pill ${problemCount > 0 ? 'health-pill-problem' : ''}`}>
            {problemCount} need{problemCount === 1 ? 's' : ''} attention
          </span>
          <span className="health-pill">{notChecked} not checked</span>
        </div>

        <ul className="health-list">
          {rows.map(({ adapter }) => {
            const record = health[adapter.id];
            const status = record?.status ?? 'none';
            const login = loginState[adapter.id];
            const problem = record && record.status !== 'ok';
            const needsLogin = adapter.claimMode !== 'manual' && (login === false || (login !== true && status === 'auth'));
            return (
              <li key={adapter.id} className={`health-row ${problem ? 'health-row-problem' : ''}`}>
                <div className="health-main">
                  <div className="health-head">
                    <span className="health-store">{adapter.displayName}</span>
                    <span className={`health-status health-${status}`}>
                      {status === 'auth' && login === true ? 'Sign-in detected. Recheck store.' : statusLabel(record)}
                    </span>
                  </div>
                  <div className="health-meta">
                    <span className={`login login-${login === true ? 'in' : login === false ? 'out' : 'unknown'}`}>
                      {login === true ? 'Signed in' : login === false ? 'Signed out' : 'Sign-in not checked'}
                    </span>
                    <span className="health-time">
                      {record ? `Checked ${timeLabel(record.at, now)}` : 'Never checked'}
                    </span>
                  </div>
                  {record?.message && (record.status !== 'ok' || record.manualOffers) && !(status === 'auth' && login === true) ? (
                    <span className="health-message">{record.message}</span>
                  ) : null}
                </div>
                <div className="health-actions">
                  {needsLogin || status === 'tab-needed' ? (
                    <a className="btn btn-small btn-primary" href={adapter.loginUrl} onClick={e => reuseStorePage(e, adapter)} target="_blank" rel="noreferrer">
                      {needsLogin ? 'Log in' : adapter.id === 'primegaming' ? 'Claim Games' : 'Open'}
                    </a>
                  ) : null}
                  {problem || record?.manualOffers ? (
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={checking !== null}
                      onClick={() => void retry(adapter.id)}
                    >
                      {checking === adapter.id ? 'Checking…' : record?.manualOffers ? 'Refresh' : 'Try again'}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>

        {feedback ? (
          <p className="health-feedback" role="status">
            {feedback}
          </p>
        ) : null}
        <footer className="dialog-footer">
          <button type="button" className="btn btn-primary" onClick={copy}>
            <Icon name="copy" /> Copy problem report
          </button>
          <a
            className="btn"
            href={buildProblemIssueUrl(report)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Report a problem on GitHub"
          >
            <Icon name="external" /> {t('footerReportProblem', 'Report a problem')}
          </a>
        </footer>
      </div>
    </div>
  );
}
