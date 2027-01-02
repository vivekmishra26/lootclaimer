/** Pacing and resilience constants (Section 4.6). Values are milliseconds unless noted. */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Epic claim tabs: strictly one at a time, random pause between tabs. */
export const EPIC_PAUSE_MIN = 30_000;
export const EPIC_PAUSE_MAX = 90_000;
export const EPIC_TAB_HARD_CAP = 15 * MINUTE;
/** How long a user has to pass a captcha or gate on a claim tab. */
export const EPIC_USER_WAIT_CAP = 10 * MINUTE;

/** Other stores: pause after a finished claim tab before the next one opens. */
export const OTHER_TAB_SPACING = 1_500;
/** Hard cap for a non-Epic claim tab, so one stuck page cannot block the queue. */
export const OTHER_TAB_HARD_CAP = 3 * MINUTE;

/** Retry rules. */
export const RETRY_INTERVAL = 24 * HOUR;
export const RETRY_SHORT_INTERVAL = 3 * HOUR;
export const RETRY_SHORT_WINDOW = 24 * HOUR;

/** First-install grace before the first automatic claim. */
export const FIRST_CLAIM_GRACE = 30 * MINUTE;
/** Manual runs cancel the grace. */

/** Service-worker keep-alive during waits. */
export const KEEP_ALIVE_INTERVAL = 3_000;
export const KEEP_ALIVE_AFTER = 10_000;

/** Prime Gaming fallback tab check. */
export const PRIME_FALLBACK_DAYS = [4, 5]; // Thursday, Friday (getDay)
export const PRIME_CATCHUP_MS = 6 * DAY;

export const ACTIVITY_LOG_MAX = 300;
export const SEEN_GAMES_MAX = 300;

export const ALARM_PERIODIC = 'lootclaimer-periodic';
export const ALARM_FIRST_GRACE = 'lootclaimer-first-grace';
export const ALARM_OFFLINE_RETRY = 'lootclaimer-offline-retry';

export const FREQUENCIES = ['hourly', '6h', '12h', 'daily'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_MINUTES: Record<Frequency, number> = {
  hourly: 60,
  '6h': 6 * 60,
  '12h': 12 * 60,
  daily: 24 * 60,
};
