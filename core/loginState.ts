import { browser } from 'wxt/browser';
import { getValue, type StorageSchema } from './storage.ts';
import type { PlatformId } from './types.ts';

/** Tri-state: true = signed in, false = signed out, null = unknown. */
export type TriState = boolean | null;

export function normalizeLoginState(value: unknown): TriState {
  return value === true ? true : value === false ? false : null;
}

/** Unknown must never be treated as signed out. */
export function isDefinitelySignedOut(value: TriState | undefined): boolean {
  return value === false;
}

export function isDefinitelySignedIn(value: TriState | undefined): boolean {
  return value === true;
}

let loginWrites: Promise<unknown> = Promise.resolve();

export async function recordLoginState(platform: PlatformId, value: unknown): Promise<TriState> {
  const next = normalizeLoginState(value);
  const write = loginWrites.then(async () => {
    const [previous, timestamps] = await Promise.all([getValue('loginState'), getValue('loginConfirmedAt')]);
    const loginConfirmedAt = { ...timestamps };
    if (next === true) loginConfirmedAt[platform] = Date.now();
    else delete loginConfirmedAt[platform];
    await browser.storage.local.set({ loginState: { ...previous, [platform]: next }, loginConfirmedAt });
  });
  loginWrites = write.catch(() => {});
  await write;
  return next;
}

// Only use recent evidence when a fresh page check is inconclusive. Reading it
// must not renew the timestamp or override a sign-out or a verification screen.
export async function recentlySignedIn(platform: PlatformId): Promise<boolean> {
  await loginWrites;
  const [state, times] = await Promise.all([getValue('loginState'), getValue('loginConfirmedAt')]);
  const age = Date.now() - (times[platform] ?? NaN);
  return state[platform] === true && age >= 0 && age < 15 * 60_000;
}

export async function getLoginState(platform: PlatformId): Promise<TriState> {
  await loginWrites;
  return normalizeLoginState((await getValue('loginState'))[platform]);
}

export type { StorageSchema };
