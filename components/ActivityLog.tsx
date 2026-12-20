import type { LogEntry } from '@/core/storage';
import { PLATFORM_LABELS } from '@/core/gameView';
import { Icon } from './Icon.tsx';

interface ActivityLogProps {
  log: LogEntry[];
  onClear: () => void;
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

export function ActivityLog({ log, onClear, now = Date.now() }: ActivityLogProps) {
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
        <button type="button" className="btn btn-small" onClick={onClear}>
          <Icon name="trash" size={14} /> Clear
        </button>
      </div>
      <ul className="log">
        {[...log].reverse().map((entry, i) => (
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
