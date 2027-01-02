import { RETRY_INTERVAL, RETRY_SHORT_INTERVAL, RETRY_SHORT_WINDOW } from './constants.ts';
import { getValue, setValue, type StorageSchema } from './storage.ts';
import type { FreeGame, PlatformId } from './types.ts';

/**
 * Retry interval for one game: 24 h, or 3 h when the offer ends within the next 24 h.
 */
export function retryIntervalFor(game: Pick<FreeGame, 'endDate'>, now: number): number {
  const end = game.endDate ? Date.parse(game.endDate) : NaN;
  if (Number.isFinite(end) && end > now && end - now <= RETRY_SHORT_WINDOW) {
    return RETRY_SHORT_INTERVAL;
  }
  return RETRY_INTERVAL;
}

/** True when a game may be attempted again (never tried, or the retry interval has passed). */
export function isAttemptDue(
  lastAttemptAt: number | null | undefined,
  game: Pick<FreeGame, 'endDate'>,
  now: number,
): boolean {
  if (lastAttemptAt == null) return true;
  if (lastAttemptAt > now) return true; // clock skew: do not lock the game out
  return now - lastAttemptAt >= retryIntervalFor(game, now);
}

export function attemptKey(platform: PlatformId, gameKey: string): string {
  return `${platform}:${gameKey}`;
}

export function isClaimed(
  claimed: StorageSchema['claimed'],
  platform: PlatformId,
  gameKey: string,
): boolean {
  const map = claimed[platform];
  return !!map && Object.hasOwn(map, gameKey) && Number.isFinite(map[gameKey]);
}

export function isRegionUnavailable(
  unavailable: StorageSchema['unavailable'],
  platform: PlatformId,
  gameKey: string,
): boolean {
  return Boolean(unavailable[attemptKey(platform, gameKey)]);
}

export async function recordAttempt(platform: PlatformId, gameKey: string, now = Date.now()): Promise<void> {
  const attempts = { ...(await getValue('attempts')) };
  attempts[platform] = { ...(attempts[platform] ?? {}), [gameKey]: now };
  await setValue('attempts', attempts);
}

export async function clearAttempt(platform: PlatformId, gameKey: string): Promise<void> {
  const attempts = { ...(await getValue('attempts')) };
  if (attempts[platform] && gameKey in attempts[platform]!) {
    const copy = { ...attempts[platform] };
    delete copy[gameKey];
    attempts[platform] = copy;
    await setValue('attempts', attempts);
  }
}

export async function markClaimed(platform: PlatformId, gameKey: string, now = Date.now()): Promise<void> {
  const claimed = { ...(await getValue('claimed')) };
  claimed[platform] = { ...(claimed[platform] ?? {}), [gameKey]: now };
  await setValue('claimed', claimed);
  const totalClaimed = (await getValue('totalClaimed')) + 1;
  await setValue('totalClaimed', totalClaimed);
}

export async function markUnavailable(platform: PlatformId, gameKey: string, now = Date.now()): Promise<void> {
  const unavailable = { ...(await getValue('unavailable')), [attemptKey(platform, gameKey)]: now };
  await setValue('unavailable', unavailable);
}
