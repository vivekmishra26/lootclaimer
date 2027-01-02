import { t } from '@/core/i18n';
import { useState } from 'react';
import { redemptionTarget, redeemGroupFor } from '@/core/storeLinks';
import type { AccessGroupId } from '@/core/types';
import type { PendingRedemption } from '@/core/storage';

interface PendingRedemptionsProps {
  items: PendingRedemption[];
  granted: ReadonlySet<AccessGroupId>;
  onAllow: (group: AccessGroupId) => void;
  onRetry: (item: PendingRedemption) => void;
  onDismiss: (item: PendingRedemption) => void;
}

const STORE_LABELS: Record<PendingRedemption['store'], string> = {
  steam: 'Steam',
  gog: 'GOG',
  microsoft: 'Microsoft Store',
  legacyGames: 'Legacy Games',
  epic: 'Epic Games',
  amazon: 'Amazon Games',
  other: 'Other store',
};

export function PendingRedemptions({ items, onRetry, onDismiss, granted, onAllow }: PendingRedemptionsProps) {
  const [copy, setCopy] = useState<{ id: string; message: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (items.length === 0) return null;
  return (
    <section className="pending" aria-label="Pending redemptions">
      <h2 className="section-title">Codes to redeem</h2>
      <p className="hint">Keep a copy of each code until the store confirms redemption.</p>
      <ul className="pending-list">
        {items.map((item) => {
          const url = redemptionTarget(item.store);
          const group = redeemGroupFor(item.store);
          return (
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
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(item.code);
                      setCopy({ id: item.id, message: 'Copied' });
                    } catch {
                      setCopy({ id: item.id, message: 'Select the code and copy it manually.' });
                    }
                  }}
                >
                  {t('copyCode', 'Copy code')}
                </button>
                {copy?.id === item.id && <span role="status">{copy.message}</span>}
                {url && group ? (
                  <>
                    {granted.has(group) ? (
                      <button
                        type="button"
                        className="btn btn-small btn-primary"
                        onClick={() => onRetry(item)}
                      >
                        {t('retry', 'Retry')}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-small" onClick={() => onAllow(group)}>
                        {t('allowAccess', 'Allow access')}
                      </button>
                    )}
                    <a className="btn btn-small" href={url} target="_blank" rel="noopener noreferrer">
                      {t('openOffer', 'Open')}
                    </a>
                  </>
                ) : item.store === 'steam' && url ? (
                  <>
                    <button className="btn btn-small btn-primary" onClick={() => onRetry(item)}>
                      Activate key
                    </button>
                    <a className="btn btn-small" href={url} target="_blank" rel="noopener noreferrer">
                      Open Steam
                    </a>
                  </>
                ) : (
                  <span>Redeem manually with {STORE_LABELS[item.store]}.</span>
                )}
                {confirmId === item.id ? (
                  <>
                    <span>Remove this saved code?</span>
                    <button className="btn btn-small" onClick={() => setConfirmId(null)}>
                      Keep code
                    </button>
                    <button
                      className="btn btn-small"
                      onClick={() => {
                        setConfirmId(null);
                        onDismiss(item);
                      }}
                    >
                      Remove code
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => setConfirmId(item.id)}
                    aria-label={`Dismiss ${item.title}`}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
