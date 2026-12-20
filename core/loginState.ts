import { getValue, setValue, type StorageSchema } from './storage.ts';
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

export async function recordLoginState(platform: PlatformId, value: unknown): Promise<TriState> {
  const next = normalizeLoginState(value);
  const state = { ...(await getValue('loginState')), [platform]: next };
  await setValue('loginState', state);
  return next;
}

export async function getLoginState(platform: PlatformId): Promise<TriState> {
  return normalizeLoginState((await getValue('loginState'))[platform]);
}

export type { StorageSchema };
