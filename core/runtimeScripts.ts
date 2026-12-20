import type { Browser } from 'wxt/browser';
import { browser } from 'wxt/browser';
import {
  ACCESS_GROUP_IDS,
  ACCESS_GROUP_ORIGINS,
  RUNTIME_CONTENT_SCRIPTS,
  RUNTIME_SCRIPT_IDS,
  type AccessGroupId,
  type RuntimeScriptId,
} from './accessGroups.ts';

type RegisteredContentScript = Browser.scripting.RegisteredContentScript;

/** Optional hosts the user currently granted (subset of all optional origins). */
export async function grantedOptionalOrigins(): Promise<Set<string>> {
  try {
    const granted = await browser.permissions.getAll();
    return new Set(granted.origins ?? []);
  } catch {
    return new Set();
  }
}

export async function hasPermissionForOrigins(origins: readonly string[]): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: [...origins] });
  } catch {
    return false;
  }
}

export async function requestOrigins(origins: readonly string[]): Promise<boolean> {
  try {
    return await browser.permissions.request({ origins: [...origins] });
  } catch {
    return false;
  }
}

export function registrationFor(
  id: RuntimeScriptId,
  granted: ReadonlySet<string>,
): RegisteredContentScript | null {
  const def = RUNTIME_CONTENT_SCRIPTS[id];
  const matches = [...ACCESS_GROUP_ORIGINS[def.group], ...def.matches].filter((m) =>
    granted.has(m),
  );
  const unique = [...new Set(matches)];
  if (unique.length === 0) return null;
  return {
    id: `lootclaimer-${id}`,
    js: [`content-scripts/${id}.js`],
    matches: unique,
    runAt: def.runAt,
    allFrames: def.allFrames,
    persistAcrossSessions: false,
  };
}

function keyOf(script: RegisteredContentScript): string {
  return JSON.stringify({
    js: (script.js ?? []).map((p) => p.replace(/^\//, '')),
    matches: [...(script.matches ?? [])].sort(),
    runAt: script.runAt ?? 'document_idle',
    allFrames: script.allFrames ?? false,
  });
}

/** Register runtime content scripts for granted groups; unregister the rest. */
export async function syncRuntimeContentScripts(): Promise<void> {
  if (!browser.scripting?.getRegisteredContentScripts) return;
  const granted = await grantedOptionalOrigins();
  let existing: RegisteredContentScript[] = [];
  try {
    existing = await browser.scripting.getRegisteredContentScripts();
  } catch {
    existing = [];
  }
  const ours = new Map(existing.filter((s) => s.id?.startsWith('lootclaimer-')).map((s) => [s.id!, s]));

  for (const id of RUNTIME_SCRIPT_IDS) {
    const desired = registrationFor(id, granted);
    const current = ours.get(`lootclaimer-${id}`);
    try {
      if (!desired) {
        if (current) await browser.scripting.unregisterContentScripts({ ids: [`lootclaimer-${id}`] });
        continue;
      }
      if (current && keyOf(current) === keyOf(desired)) continue;
      if (current) {
        await browser.scripting.unregisterContentScripts({ ids: [`lootclaimer-${id}`] });
      }
      await browser.scripting.registerContentScripts([desired]);
    } catch {
      // Registration can fail while the browser is starting; the next sync retries.
    }
  }
}

export type { AccessGroupId };
export const ALL_ACCESS_GROUPS = ACCESS_GROUP_IDS;
