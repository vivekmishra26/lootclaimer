import { describe, it, expect } from 'vitest';
import { HOUR, DAY } from '@/core/constants';
import { isAttemptDue, retryIntervalFor } from '@/core/attempts';

const NOW = Date.parse('2026-12-20T12:00:00Z');

describe('retry interval math', () => {
  it('uses 24 hours for a game with no end date', () => {
    expect(retryIntervalFor({ endDate: null }, NOW)).toBe(24 * HOUR);
  });

  it('uses 3 hours when the offer ends within 24 hours', () => {
    const end = new Date(NOW + 5 * HOUR).toISOString();
    expect(retryIntervalFor({ endDate: end }, NOW)).toBe(3 * HOUR);
  });

  it('uses 24 hours when the offer ends in more than 24 hours', () => {
    const end = new Date(NOW + 3 * DAY).toISOString();
    expect(retryIntervalFor({ endDate: end }, NOW)).toBe(24 * HOUR);
  });

  it('uses 24 hours when the end date is already past or invalid', () => {
    expect(retryIntervalFor({ endDate: new Date(NOW - HOUR).toISOString() }, NOW)).toBe(24 * HOUR);
    expect(retryIntervalFor({ endDate: 'not a date' }, NOW)).toBe(24 * HOUR);
  });

  it('is due when never attempted', () => {
    expect(isAttemptDue(null, { endDate: null }, NOW)).toBe(true);
  });

  it('is not due 23 hours after an attempt for a long offer', () => {
    const end = new Date(NOW + 5 * DAY).toISOString();
    expect(isAttemptDue(NOW - 23 * HOUR, { endDate: end }, NOW)).toBe(false);
  });

  it('is due 24 hours after an attempt for a long offer', () => {
    expect(isAttemptDue(NOW - 24 * HOUR, { endDate: null }, NOW)).toBe(true);
  });

  it('is due again after 3 hours when the offer ends soon', () => {
    const end = new Date(NOW + 2 * HOUR).toISOString();
    expect(isAttemptDue(NOW - 2 * HOUR, { endDate: end }, NOW)).toBe(false);
    expect(isAttemptDue(NOW - 3 * HOUR, { endDate: end }, NOW)).toBe(true);
  });

  it('treats a future attempt timestamp (clock skew) as due', () => {
    expect(isAttemptDue(NOW + HOUR, { endDate: null }, NOW)).toBe(true);
  });
});
