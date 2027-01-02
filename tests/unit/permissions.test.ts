import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { browser } from 'wxt/browser';
import { allowStores, completePendingPermission, isStoreRunnable, markPendingPermission, setStoreEnabled } from '@/core/permissions';
import { getValue } from '@/core/storage';
import { isDefinitelySignedOut, normalizeLoginState, recordLoginState } from '@/core/loginState';
import type { AccessGroupId } from '@/core/types';

describe('permission gating', () => {
  it('a store is runnable only when enabled and granted', () => {
    const granted = new Set<AccessGroupId>(['gog']);
    expect(isStoreRunnable({ id: 'gog', accessGroup: 'gog' }, { gog: true }, granted)).toBe(true);
    expect(isStoreRunnable({ id: 'gog', accessGroup: 'gog' }, { gog: false }, granted)).toBe(false);
    expect(isStoreRunnable({ id: 'itch', accessGroup: 'itch' }, { itch: true }, granted)).toBe(false);
    expect(isStoreRunnable({ id: 'steam', accessGroup: null }, { steam: true }, new Set())).toBe(true);
  });

  it('revoked permission turns an enabled store off', () => {
    expect(isStoreRunnable({ id: 'epic', accessGroup: 'epicStore' }, { epic: true }, new Set())).toBe(false);
  });

  it('enabling a store asks for its permission; a refusal keeps it off', async () => {
    const request = async () => false;
    const on = await setStoreEnabled({ id: 'gog', accessGroup: 'gog' }, true, request);
    expect(on).toBe(false);
    expect((await getValue('enabled')).gog).toBeUndefined();
  });

  it('enabling with a granted permission stores the flag', async () => {
    const request = async () => true;
    const on = await setStoreEnabled({ id: 'gog', accessGroup: 'gog' }, true, request);
    expect(on).toBe(true);
    expect((await getValue('enabled')).gog).toBe(true);
  });

  it('disabling clears the flag', async () => {
    await setStoreEnabled({ id: 'gog', accessGroup: 'gog' }, true, async () => true);
    await setStoreEnabled({ id: 'gog', accessGroup: 'gog' }, false);
    expect((await getValue('enabled')).gog).toBe(false);
  });

  it('Firefox quirk: a pending request completed after the popup closed enables the store in the background', async () => {
    await markPendingPermission('gog', 'gog');
    expect((await getValue('pendingPermission'))?.platform).toBe('gog');
    vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => true as unknown as void);
    await completePendingPermission();
    expect((await getValue('enabled')).gog).toBe(true);
    expect(await getValue('pendingPermission')).toBeNull();
  });

  it('Firefox quirk: a pending request that was denied does not enable the store and clears the marker', async () => {
    await markPendingPermission('itch', 'itch');
    vi.spyOn(browser.permissions, 'contains').mockImplementation(async () => false as unknown as void);
    await completePendingPermission();
    expect((await getValue('enabled')).itch).toBeUndefined();
    expect(await getValue('pendingPermission')).toBeNull();
  });

  it('core stores need no permission prompt', async () => {
    let asked = false;
    const on = await setStoreEnabled({ id: 'steam', accessGroup: null }, true, async () => {
      asked = true;
      return false;
    });
    expect(on).toBe(true);
    expect(asked).toBe(false);
  });
});

describe('login state tri-state', () => {
  beforeEach(() => fakeBrowser.reset());

  it('unknown (null/undefined) is never signed out', () => {
    expect(isDefinitelySignedOut(null)).toBe(false);
    expect(isDefinitelySignedOut(undefined)).toBe(false);
    expect(isDefinitelySignedOut(true)).toBe(false);
    expect(isDefinitelySignedOut(false)).toBe(true);
  });

  it('normalises odd values to unknown', () => {
    expect(normalizeLoginState('yes')).toBe(null);
    expect(normalizeLoginState(1)).toBe(null);
    expect(normalizeLoginState(true)).toBe(true);
    expect(normalizeLoginState(false)).toBe(false);
  });

  it('records and reads login state', async () => {
    expect(await recordLoginState('steam', false)).toBe(false);
    expect(await recordLoginState('gog', null)).toBe(null);
    const states = await getValue('loginState');
    expect(states.steam).toBe(false);
    expect(states.gog).toBe(null);
  });
});

it('requests store hosts in one gesture and preserves settings on denial or approval', async () => {
  const { ADAPTERS } = await import('@/core/registry');
  const { ACCESS_GROUP_ORIGINS } = await import('@/core/accessGroups');
  await browser.storage.local.set({ enabled: { steam: true } });
  const before = await getValue('settings');
  const request = vi.fn(async (_origins: readonly string[]) => false);
  const pending = allowStores(ADAPTERS, request);
  expect(request).toHaveBeenCalledTimes(1);
  const origins = request.mock.calls[0]![0];
  expect(origins).toContain('https://store.epicgames.com/*');
  for (const origin of [...ACCESS_GROUP_ORIGINS.microsoft, ...ACCESS_GROUP_ORIGINS.legacyGames, ...ACCESS_GROUP_ORIGINS.steamApi])
    expect(origins).not.toContain(origin);
  expect(await pending).toBe(false);
  expect(await getValue('enabled')).toEqual({ steam: true });
  expect(await allowStores(ADAPTERS, async () => true)).toBe(true);
  expect(await getValue('enabled')).toEqual(Object.fromEntries(ADAPTERS.map(a => [a.id, true])));
  expect(await getValue('settings')).toEqual(before);
});
