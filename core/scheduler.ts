import { browser } from 'wxt/browser';
import {
  ALARM_FIRST_GRACE,
  ALARM_OFFLINE_RETRY,
  ALARM_PERIODIC,
  FIRST_CLAIM_GRACE,
  FREQUENCY_MINUTES,
  type Frequency,
} from './constants.ts';
import { getValue, setValue, type Settings } from './storage.ts';

/** Start of the most recent daily slot at `claimHour` local time. */
export function lastSlotStart(nowMs: number, claimHour: number): number {
  const d = new Date(nowMs);
  d.setHours(claimHour, 0, 0, 0);
  if (d.getTime() > nowMs) d.setDate(d.getDate() - 1);
  return d.getTime();
}

/** Start of the next daily slot at `claimHour` local time. */
export function nextSlotStart(nowMs: number, claimHour: number): number {
  const d = new Date(nowMs);
  d.setHours(claimHour, 0, 0, 0);
  if (d.getTime() <= nowMs) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Daily mode: due when there was no run yet, or the last run was before the current slot. */
export function isDailyClaimDue(nowMs: number, lastRunAt: number | null, claimHour: number): boolean {
  if (lastRunAt == null) return true;
  return lastRunAt < lastSlotStart(nowMs, claimHour);
}

/** Scheduled (non-manual) run due check for every frequency. */
export function isScheduledRunDue(
  nowMs: number,
  lastRunAt: number | null,
  settings: Pick<Settings, 'frequency' | 'claimHour'>,
): boolean {
  if (settings.frequency === 'daily') return isDailyClaimDue(nowMs, lastRunAt, settings.claimHour);
  if (lastRunAt == null) return true;
  return nowMs - lastRunAt >= FREQUENCY_MINUTES[settings.frequency] * 60_000;
}

export type AlarmTiming = { when: number; periodInMinutes: number } | { periodInMinutes: number };

/** Timing for the periodic run alarm. Daily mode fires at the preferred hour. */
export function periodicAlarmTiming(
  settings: Pick<Settings, 'frequency' | 'claimHour'>,
  nowMs: number,
): AlarmTiming {
  if (settings.frequency === 'daily') {
    return { when: nextSlotStart(nowMs, settings.claimHour), periodInMinutes: 24 * 60 };
  }
  return { periodInMinutes: FREQUENCY_MINUTES[settings.frequency as Exclude<Frequency, 'daily'>] };
}

/** First-install grace: automatic claims start 30 minutes after install. */
export function isGraceOver(installedAt: number, nowMs: number, gracePending: boolean): boolean {
  if (!gracePending) return true;
  return nowMs - installedAt >= FIRST_CLAIM_GRACE;
}

/** Alarm names handled by the background. */
export type AlarmName = typeof ALARM_PERIODIC | typeof ALARM_FIRST_GRACE | typeof ALARM_OFFLINE_RETRY;

export async function configureSchedule(
  settings: Pick<Settings, 'frequency' | 'claimHour'>,
  nowMs = Date.now(),
): Promise<void> {
  const timing = periodicAlarmTiming(settings, nowMs);
  await browser.alarms.clear(ALARM_PERIODIC);
  await browser.alarms.create(ALARM_PERIODIC, timing);
}

export async function armFirstGrace(installedAt: number): Promise<void> {
  await browser.alarms.clear(ALARM_FIRST_GRACE);
  await browser.alarms.create(ALARM_FIRST_GRACE, { when: installedAt + FIRST_CLAIM_GRACE });
}

/** A manual run cancels the grace. */
export async function cancelFirstGrace(): Promise<void> {
  await browser.alarms.clear(ALARM_FIRST_GRACE);
  const gracePending = await getValue('gracePending');
  if (gracePending) await setValue('gracePending', false);
}

export async function scheduleOfflineRetry(delayMinutes = 30): Promise<void> {
  await browser.alarms.clear(ALARM_OFFLINE_RETRY);
  await browser.alarms.create(ALARM_OFFLINE_RETRY, { delayInMinutes: Math.max(1, delayMinutes) });
}

export async function clearOfflineRetry(): Promise<void> {
  await browser.alarms.clear(ALARM_OFFLINE_RETRY);
}

/** On browser start: recreate alarms, because alarms do not always survive a restart. */
export async function initializeAlarms(nowMs = Date.now()): Promise<void> {
  await syncEpicRelease(nowMs);
  const settings = await getValue('settings');
  const installedAt = await getValue('installedAt');
  const gracePending = await getValue('gracePending');
  // A service worker may restart every minute. Keep the original firing time.
  const existing = await browser.alarms.get(ALARM_PERIODIC);
  const timing = periodicAlarmTiming(settings, nowMs);
  if (!existing || existing.periodInMinutes !== timing.periodInMinutes ||
      (settings.frequency === 'daily' && new Date(existing.scheduledTime).getHours() !== settings.claimHour)) {
    await configureSchedule(settings, nowMs);
  }

  if (!isGraceOver(installedAt, nowMs, gracePending)) {
    await armFirstGrace(installedAt);
  }
}

export const EPIC_RELEASE_ALARM = 'lootclaimer-epic-release';
export function nextEpicRelease(upcoming: {startDate?: string | null}[], now: number) {
  const times = upcoming.map(g => Date.parse(g.startDate ?? '') + 60_000)
    .filter(time => Number.isFinite(time) && time > now);
  return times.length ? Math.min(...times) : null;
}

export async function syncEpicRelease(now = Date.now()) {
  const [enabled, games, existing] = await Promise.all([
    getValue('enabled'), getValue('games'), browser.alarms.get(EPIC_RELEASE_ALARM),
  ]);
  const when = enabled.epic ? nextEpicRelease(games.epic?.upcoming ?? [], now) : null;
  if (when != null) {
    if (existing?.scheduledTime !== when) await browser.alarms.create(EPIC_RELEASE_ALARM, { when });
  } else if (existing && (!enabled.epic || existing.scheduledTime > now)) {
    await browser.alarms.clear(EPIC_RELEASE_ALARM);
  }
}
