import { ACTIVITY_LOG_MAX } from './constants.ts';
import { getValue, setValue, type LogEntry } from './storage.ts';
import type { PlatformId } from './types.ts';

/** Local-only ring buffer of activity lines. Nothing leaves the browser. */
export function appendLogLine(
  log: LogEntry[],
  entry: Omit<LogEntry, 'at'> & { at?: number },
  max = ACTIVITY_LOG_MAX,
): LogEntry[] {
  const line: LogEntry = { at: entry.at ?? Date.now(), level: entry.level, message: entry.message };
  if (entry.platform) line.platform = entry.platform;
  const next = [...log, line];
  return next.length > max ? next.slice(next.length - max) : next;
}

let chain: Promise<void> = Promise.resolve();

export function log(
  level: LogEntry['level'],
  message: string,
  platform?: PlatformId,
): Promise<void> {
  chain = chain
    .then(async () => {
      const current = await getValue('activityLog');
      const next = appendLogLine(current, { level, message, platform });
      await setValue('activityLog', next);
    })
    .catch(() => undefined);
  return chain;
}

export async function clearLog(): Promise<void> {
  await setValue('activityLog', []);
}
