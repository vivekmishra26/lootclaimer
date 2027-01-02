import { useState } from 'react';
import type { LogEntry } from '@/core/storage';
import { PLATFORM_LABELS } from '@/core/gameView';
import type { PlatformId } from '@/core/types';
import { Icon } from './Icon.tsx';

interface ActivityLogProps {
  log: LogEntry[];
  onClear: () => void;
  onCopyReport?: () => Promise<void> | void;
  now?: number;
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

export function ActivityLog({ log, onClear, onCopyReport, now = Date.now() }: ActivityLogProps) {
  const [feedback, setFeedback] = useState('');
  const copy = async () => {
    try { await onCopyReport?.(); setFeedback('Copied problem report.'); }
    catch { setFeedback('Copy failed. Check clipboard access and try again.'); }
  };
  const [filter, setFilter] = useState<PlatformId | 'all'>('all');
  const stores = [...new Set(log.map((e) => e.platform).filter((p): p is PlatformId => Boolean(p)))];
  const activeFilter: PlatformId | 'all' = filter !== 'all' && stores.includes(filter) ? filter : 'all';
  const visible = activeFilter === 'all' ? log : log.filter((e) => e.platform === activeFilter);

  if (log.length === 0) {
    return (
      <section className="empty" aria-label="Activity">
        <p className="empty-title">Nothing yet</p>
        <p className="empty-text">Checks and claims are listed here. The log stays in this browser.</p>
      </section>
    );
  }
  return (
    <section className="activity" aria-label="Activity">
      <div className="activity-head">
        <h2 className="section-title">Recent activity</h2>
        <div className="activity-tools">
          {stores.length > 0 ? (
            <select
              value={activeFilter}
              onChange={(e) => setFilter(e.target.value as PlatformId | 'all')}
              aria-label="Filter activity by store"
            >
              <option value="all">All stores</option>
              {stores.map((p) => (
                <option key={p} value={p}>
                  {PLATFORM_LABELS[p]}
                </option>
              ))}
            </select>
          ) : null}
          {onCopyReport ? (
            <button type="button" className="btn btn-small" onClick={() => void copy()}>
              <Icon name="copy" size={13} /> Copy problem report
            </button>
          ) : null}
          <button type="button" className="btn btn-small" onClick={onClear}>
            <Icon name="trash" size={13} /> Clear
          </button>
        </div>
      </div>
      {feedback ? <p role="status">{feedback}</p> : null}
      <ul className="log">
        {[...visible].reverse().map((entry, i) => (
          <li key={`${entry.at}-${i}`} className={`log-line log-${entry.level}`}>
            <span className="log-dot" aria-hidden="true" />
            <div className="log-body">
              <span className="log-time">{timeLabel(entry.at, now)}</span>
              {entry.platform ? <span className="log-platform">{PLATFORM_LABELS[entry.platform]}</span> : null}
              <span className="log-message">{entry.message}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
