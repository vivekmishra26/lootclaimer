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

/** Firefox MV2 replacement for chrome.scripting.registerContentScripts. */
interface FirefoxContentScriptsApi {
  register(options: {
    js: { file: string }[];
    matches: string[];
    runAt?: string;
    allFrames?: boolean;
  }): Promise<{ unregister(): Promise<void> }>;
}

interface FirefoxRegistration {
  key: string;
  unregister(): Promise<void>;
}

const firefoxRegistrations = new Map<RuntimeScriptId, FirefoxRegistration>();

/** Optional hosts the user currently granted (subset of all optional origins). Returns null on error. */
export async function grantedOptionalOrigins(): Promise<Set<string> | null> {
  try {
    const granted = await browser.permissions.getAll();
    return new Set(granted.origins ?? []);
  } catch (err) {
    console.warn('[LootClaimer] permissions.getAll failed:', err instanceof Error ? err.message : String(err));
    return null;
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
  const matches = [...new Set(def.matches.filter((m) => granted.has(m)))];
  if (matches.length === 0) return null;
  return {
    id: `lootclaimer-${id}`,
    js: [`content-scripts/${id}.js`],
    matches,
    runAt: def.runAt,
    allFrames: def.allFrames,
    persistAcrossSessions: false,
  };
}

function keyOf(script: Pick<RegisteredContentScript, 'js' | 'matches' | 'runAt' | 'allFrames'>): string {
  return JSON.stringify({
    js: (script.js ?? []).map((p) => p.replace(/^\//, '')),
    matches: [...(script.matches ?? [])].sort(),
    runAt: script.runAt ?? 'document_idle',
    allFrames: script.allFrames ?? false,
  });
}

function firefoxContentScripts(): FirefoxContentScriptsApi | null {
  const api = (browser as unknown as { contentScripts?: FirefoxContentScriptsApi }).contentScripts;
  return api && typeof api.register === 'function' ? api : null;
}

/** Test helper only. */
export function resetFirefoxRegistrationsForTest(): void {
  firefoxRegistrations.clear();
}

async function syncWithFirefoxContentScripts(api: FirefoxContentScriptsApi, granted: ReadonlySet<string>): Promise<void> {
  for (const id of RUNTIME_SCRIPT_IDS) {
    const desired = registrationFor(id, granted);
    const current = firefoxRegistrations.get(id);
    if (!desired) {
      if (current) {
        try {
          await current.unregister();
          firefoxRegistrations.delete(id);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/not found|already|invalid/i.test(msg)) firefoxRegistrations.delete(id);
          else console.warn('[LootClaimer] content script unregister failed:', id, msg);
        }
      }
      continue;
    }
    const key = keyOf(desired);
    if (current && current.key === key) continue;
    if (current) {
      try {
        await current.unregister();
        firefoxRegistrations.delete(id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/not found|already|invalid/i.test(msg)) {
          firefoxRegistrations.delete(id);
        } else {
          console.warn('[LootClaimer] content script unregister failed:', id, msg);
          continue;
        }
      }
    }
    try {
      const handle = await api.register({
        js: (desired.js ?? []).map(file => ({ file })),
        matches: desired.matches ?? [],
        runAt: desired.runAt,
        allFrames: desired.allFrames,
      });
      firefoxRegistrations.set(id, { key, unregister: () => handle.unregister() });
    } catch (err) {
      console.warn('[LootClaimer] content script register failed:', id, err instanceof Error ? err.message : String(err));
    }
  }
}

/** Register runtime content scripts for granted groups; unregister the rest. */
let registrationWork = Promise.resolve();
export function syncRuntimeContentScripts(): Promise<void> {
  // Permission events, startup and popup requests can overlap. Firefox returns
  // a distinct unregister handle for every registration, even identical ones.
  const next = registrationWork.then(syncGrantedScripts);
  registrationWork = next.catch(() => {});
  return next;
}

async function syncGrantedScripts(): Promise<void> {
  const granted = await grantedOptionalOrigins();
  if (granted === null) return;

  // Chromium MV3: chrome.scripting.registerContentScripts.
  if (browser.scripting?.getRegisteredContentScripts) {
    let existing: RegisteredContentScript[] = [];
    try {
      existing = await browser.scripting.getRegisteredContentScripts();
    } catch (err) {
      console.warn('[LootClaimer] getRegisteredContentScripts failed:', err instanceof Error ? err.message : String(err));
      return;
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
          if (typeof browser.scripting.updateContentScripts === 'function') {
            await browser.scripting.updateContentScripts([desired]);
            continue;
          }
          await browser.scripting.unregisterContentScripts({ ids: [`lootclaimer-${id}`] });
        }
        await browser.scripting.registerContentScripts([desired]);
      } catch (err) {
        console.warn('[LootClaimer] scripting sync failed:', id, err instanceof Error ? err.message : String(err));
      }
    }
    return;
  }

  // Firefox MV2: browser.scripting is not available; use browser.contentScripts.register.
  const firefoxApi = firefoxContentScripts();
  if (firefoxApi) await syncWithFirefoxContentScripts(firefoxApi, granted);
}

export type { AccessGroupId };
export const ALL_ACCESS_GROUPS = ACCESS_GROUP_IDS;
