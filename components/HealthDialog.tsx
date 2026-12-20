import { useState } from 'react';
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
  onRetry: (platform: PlatformId) => void;
  onCopyReport: () => Promise<void> | void;
  /** Already-scrubbed diagnostics text. */
  report: string;
}

function statusLabel(record: HealthRecord | undefined): string {
  if (!record) return 'Not checked yet';
  switch (record.status) {
    case 'ok':
      return 'OK';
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

export function HealthDialog({
  adapters,
  health,
  loginState,
  listOnly,
  onClose,
  onRetry,
  onCopyReport,
  report,
}: HealthDialogProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await onCopyReport();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        className="dialog"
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

        <ul className="health-list">
          {adapters.map((adapter) => {
            const record = health[adapter.id];
            const status = record?.status ?? 'none';
            const login = loginState[adapter.id];
            const problem = record && record.status !== 'ok';
            return (
              <li key={adapter.id} className="health-row">
                <div className="health-main">
                  <span className="health-store">{adapter.displayName}</span>
                  <span className={`health-status health-${status}`}>{statusLabel(record)}</span>
                  {login === false ? <span className="login login-out">Signed out</span> : null}
                  {record?.message ? <span className="health-message">{record.message}</span> : null}
                </div>
                {!listOnly && problem ? (
                  <button type="button" className="btn btn-small" onClick={() => onRetry(adapter.id)}>
                    Try again
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>

        <footer className="dialog-footer">
          <button type="button" className="btn btn-primary" onClick={copy}>
            <Icon name="copy" /> {copied ? 'Copied' : 'Copy problem report'}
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
