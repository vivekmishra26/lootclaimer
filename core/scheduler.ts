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
  browser.alarms.create(ALARM_PERIODIC, timing);
}

export async function armFirstGrace(installedAt: number): Promise<void> {
  await browser.alarms.clear(ALARM_FIRST_GRACE);
  browser.alarms.create(ALARM_FIRST_GRACE, { when: installedAt + FIRST_CLAIM_GRACE });
}

/** A manual run cancels the grace. */
export async function cancelFirstGrace(): Promise<void> {
  await browser.alarms.clear(ALARM_FIRST_GRACE);
  const gracePending = await getValue('gracePending');
  if (gracePending) await setValue('gracePending', false);
}

export async function scheduleOfflineRetry(delayMinutes = 30): Promise<void> {
  await browser.alarms.clear(ALARM_OFFLINE_RETRY);
  browser.alarms.create(ALARM_OFFLINE_RETRY, { delayInMinutes: Math.max(1, delayMinutes) });
}

export async function clearOfflineRetry(): Promise<void> {
  await browser.alarms.clear(ALARM_OFFLINE_RETRY);
}

/** On browser start: recreate alarms, because alarms do not always survive a restart. */
export async function initializeAlarms(nowMs = Date.now()): Promise<void> {
  const settings = await getValue('settings');
  const lastRun = await getValue('lastRun');
  const installedAt = await getValue('installedAt');
  const gracePending = await getValue('gracePending');

  if (settings.frequency === 'daily') {
    // One-shot: fire at the next slot if it is due; otherwise the alarm waits for tomorrow's slot.
    const due = isDailyClaimDue(nowMs, lastRun?.at ?? null, settings.claimHour);
    await browser.alarms.clear(ALARM_PERIODIC);
    browser.alarms.create(ALARM_PERIODIC, {
      when: due ? nowMs + 1000 : nextSlotStart(nowMs, settings.claimHour),
      periodInMinutes: 24 * 60,
    });
  } else {
    await configureSchedule(settings, nowMs);
  }

  if (!isGraceOver(installedAt, nowMs, gracePending)) {
    await armFirstGrace(installedAt);
  }
}
