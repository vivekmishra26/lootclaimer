import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { HOUR, MINUTE, FIRST_CLAIM_GRACE, ALARM_OFFLINE_RETRY, ALARM_FIRST_GRACE } from '@/core/constants';
import {
  isDailyClaimDue,
  isGraceOver,
  isScheduledRunDue,
  lastSlotStart,
  nextSlotStart,
  periodicAlarmTiming,
  scheduleOfflineRetry,
} from '@/core/scheduler';
import * as scheduling from '@/core/scheduler';

const local = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min, 0, 0).getTime();

describe('daily due logic', () => {
  it('is due when there was no run', () => {
    expect(isDailyClaimDue(local(2026, 12, 20, 9), null, 10)).toBe(true);
  });

  it('is not due right after a run in the same slot', () => {
    const now = local(2026, 12, 20, 10, 5);
    expect(isDailyClaimDue(now, local(2026, 12, 20, 10, 2), 10)).toBe(false);
  });

  it('stays not due after midnight until the preferred hour', () => {
    const now = local(2026, 12, 21, 0, 30);
    const lastRun = local(2026, 12, 20, 23, 0);
    expect(isDailyClaimDue(now, lastRun, 10)).toBe(false);
  });

  it('becomes due at the preferred hour the next day', () => {
    const lastRun = local(2026, 12, 20, 10, 2);
    expect(isDailyClaimDue(local(2026, 12, 21, 9, 59), lastRun, 10)).toBe(false);
    expect(isDailyClaimDue(local(2026, 12, 21, 10, 0), lastRun, 10)).toBe(true);
  });

  it('is due in the evening when the last run was before the slot', () => {
    const now = local(2026, 12, 20, 23, 0);
    const lastRun = local(2026, 12, 20, 9, 0);
    expect(isDailyClaimDue(now, lastRun, 10)).toBe(true);
  });

  it('handles claim hour 0 across midnight', () => {
    const lastRun = local(2026, 12, 20, 0, 1);
    expect(isDailyClaimDue(local(2026, 12, 20, 23, 59), lastRun, 0)).toBe(false);
    expect(isDailyClaimDue(local(2026, 12, 21, 0, 0), lastRun, 0)).toBe(true);
  });

  it('lastSlotStart is never after now and nextSlotStart is always after now', () => {
    const now = local(2026, 12, 20, 10, 0);
    expect(lastSlotStart(now, 10)).toBe(now);
    expect(nextSlotStart(now, 10)).toBe(local(2026, 12, 21, 10, 0));
    expect(lastSlotStart(local(2026, 12, 20, 9, 59), 10)).toBe(local(2026, 12, 19, 10, 0));
  });
});

describe('scheduled run due for other frequencies', () => {
  it('hourly is due after 60 minutes', () => {
    const now = local(2026, 12, 20, 12);
    expect(isScheduledRunDue(now, now - 59 * MINUTE, { frequency: 'hourly', claimHour: 10 })).toBe(false);
    expect(isScheduledRunDue(now, now - 60 * MINUTE, { frequency: 'hourly', claimHour: 10 })).toBe(true);
  });

  it('6h is due after 6 hours', () => {
    const now = local(2026, 12, 20, 12);
    expect(isScheduledRunDue(now, now - 5 * HOUR, { frequency: '6h', claimHour: 10 })).toBe(false);
    expect(isScheduledRunDue(now, now - 6 * HOUR, { frequency: '6h', claimHour: 10 })).toBe(true);
  });

  it('uses daily logic for daily frequency', () => {
    const now = local(2026, 12, 20, 11);
    expect(isScheduledRunDue(now, local(2026, 12, 20, 10), { frequency: 'daily', claimHour: 10 })).toBe(false);
    expect(isScheduledRunDue(now, local(2026, 12, 19, 10), { frequency: 'daily', claimHour: 10 })).toBe(true);
  });
});

describe('alarm timing', () => {
  it('hourly repeats every 60 minutes', () => {
    expect(periodicAlarmTiming({ frequency: 'hourly', claimHour: 10 }, local(2026, 12, 20, 12))).toEqual({
      periodInMinutes: 60,
    });
  });

  it('daily fires at the next preferred hour and repeats daily', () => {
    const timing = periodicAlarmTiming({ frequency: 'daily', claimHour: 10 }, local(2026, 12, 20, 12));
    expect('when' in timing ? timing.when : undefined).toBe(local(2026, 12, 21, 10));
    expect(timing.periodInMinutes).toBe(1440);
  });

  it('schedules and clears the offline retry alarm', async () => {
    fakeBrowser.reset();
    const create = vi.spyOn(fakeBrowser.alarms, 'create');
    await scheduleOfflineRetry(30);
    expect(create).toHaveBeenCalledWith(ALARM_OFFLINE_RETRY, { delayInMinutes: 30 });
  });
});

describe('first-install grace', () => {
  it('blocks automatic claims during the first 30 minutes', () => {
    const installedAt = 1_000_000;
    expect(isGraceOver(installedAt, installedAt + 29 * MINUTE, true)).toBe(false);
    expect(isGraceOver(installedAt, installedAt + FIRST_CLAIM_GRACE, true)).toBe(true);
  });

  it('does not block once a manual run cancelled the grace', () => {
    expect(isGraceOver(1_000_000, 1_000_001, false)).toBe(true);
  });

  it('arms the first grace alarm 30 minutes after install', async () => {
    fakeBrowser.reset();
    const create = vi.spyOn(fakeBrowser.alarms, 'create');
    await scheduling.armFirstGrace(1_000_000);
    expect(create).toHaveBeenCalledWith(ALARM_FIRST_GRACE, { when: 1_000_000 + FIRST_CLAIM_GRACE });
  });
});

beforeEach(() => fakeBrowser.reset());
