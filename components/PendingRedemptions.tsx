import type { PendingRedemption } from '@/core/storage';

interface PendingRedemptionsProps {
  items: PendingRedemption[];
  onRetry: (item: PendingRedemption) => void;
  onDismiss: (item: PendingRedemption) => void;
}

const STORE_LABELS: Record<PendingRedemption['store'], string> = {
  gog: 'GOG',
  microsoft: 'Microsoft Store',
  legacyGames: 'Legacy Games',
  epic: 'Epic Games',
  amazon: 'Amazon Games',
  other: 'Other store',
};

export function PendingRedemptions({ items, onRetry, onDismiss }: PendingRedemptionsProps) {
  if (items.length === 0) return null;
  return (
    <section className="pending" aria-label="Pending redemptions">
      <h2 className="section-title">Codes to redeem</h2>
      <p className="hint">These codes could not be redeemed for you. Redeem them on the store page.</p>
      <ul className="pending-list">
        {items.map((item) => (
          <li key={item.id} className="pending-item">
            <div className="pending-main">
              <span className="pending-title" translate="no">
                {item.title}
              </span>
              <span className="pending-store">{STORE_LABELS[item.store]}</span>
              <code className="pending-code">{item.code}</code>
              {item.note ? <span className="pending-note">{item.note}</span> : null}
            </div>
            <div className="pending-actions">
              <button type="button" className="btn btn-small btn-primary" onClick={() => onRetry(item)}>
                Retry
              </button>
              <a className="btn btn-small" href={item.url} target="_blank" rel="noreferrer">
                Open
              </a>
              <button type="button" className="btn btn-small" onClick={() => onDismiss(item)} aria-label={`Dismiss ${item.title}`}>
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
