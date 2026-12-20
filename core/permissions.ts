import { browser } from 'wxt/browser';
import { ACCESS_GROUP_ORIGINS, type AccessGroupId } from './accessGroups.ts';
import type { StoreAdapter } from './adapter.ts';
import { getValue, setValue, type StorageSchema } from './storage.ts';
import type { PlatformId } from './types.ts';
import { hasPermissionForOrigins, requestOrigins, syncRuntimeContentScripts } from './runtimeScripts.ts';

/** Pure gating: a store runs only if its flag is on and its host group is granted. */
export function isStoreRunnable(
  adapter: Pick<StoreAdapter, 'id' | 'accessGroup'>,
  enabled: StorageSchema['enabled'],
  granted: ReadonlySet<AccessGroupId>,
): boolean {
  if (!enabled[adapter.id]) return false;
  if (adapter.accessGroup === null) return true;
  return granted.has(adapter.accessGroup);
}

export async function grantedGroups(): Promise<Set<AccessGroupId>> {
  const set = new Set<AccessGroupId>();
  for (const group of Object.keys(ACCESS_GROUP_ORIGINS) as AccessGroupId[]) {
    if (await hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group])) set.add(group);
  }
  return set;
}

export async function hasAccessFor(group: AccessGroupId | null): Promise<boolean> {
  if (group === null) return true;
  return hasPermissionForOrigins(ACCESS_GROUP_ORIGINS[group]);
}

/**
 * Enable a store. Turning it on asks for its host permission first.
 * Returns true when the store is on afterwards.
 */
export async function setStoreEnabled(
  adapter: Pick<StoreAdapter, 'id' | 'accessGroup'>,
  on: boolean,
  request: (origins: readonly string[]) => Promise<boolean> = requestOrigins,
): Promise<boolean> {
  if (on) {
    // Ask first, while the click still counts as a user gesture.
    const granted = adapter.accessGroup === null
      ? true
      : await request(ACCESS_GROUP_ORIGINS[adapter.accessGroup]);
    if (!granted) return false;
    const enabled = { ...(await getValue('enabled')), [adapter.id]: true };
    await setValue('enabled', enabled);
    await syncRuntimeContentScripts();
    return true;
  }
  const disabled = { ...(await getValue('enabled')), [adapter.id]: false };
  await setValue('enabled', disabled);
  await syncRuntimeContentScripts();
  return false;
}

/** Firefox can close the popup during permissions.request; finish the toggle in the background. */
export async function markPendingPermission(platform: PlatformId, group: AccessGroupId): Promise<void> {
  await setValue('pendingPermission', { group, platform });
}

export async function completePendingPermission(): Promise<void> {
  const pending = await getValue('pendingPermission');
  if (!pending) return;
  const origins = ACCESS_GROUP_ORIGINS[pending.group];
  let granted = false;
  try {
    granted = await browser.permissions.contains({ origins: [...origins] });
  } catch {
    granted = false;
  }
  if (granted) {
    const enabled = { ...(await getValue('enabled')), [pending.platform]: true };
    await setValue('enabled', enabled);
  }
  await setValue('pendingPermission', null);
  await syncRuntimeContentScripts();
}
