import { describe, it, expect, vi, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fakeBrowser } from 'wxt/testing';
import { browser } from 'wxt/browser';
import config from '@/wxt.config';
import { ACCESS_GROUP_ORIGINS, CORE_HOST_PERMISSIONS, OPTIONAL_HOST_ORIGINS, RUNTIME_CONTENT_SCRIPT_MATCHES } from '@/core/accessGroups';
import { ADAPTERS } from '@/core/registry';
import { withOptionalHostAccess } from '@/core/manifest';
import { grantedOptionalOrigins, registrationFor, resetFirefoxRegistrationsForTest, syncRuntimeContentScripts } from '@/core/runtimeScripts';

const manifest = (config as unknown as { manifest: Record<string, unknown> }).manifest;
const settings = manifest.browser_specific_settings as {
  gecko: { id: string; strict_min_version: string; data_collection_permissions: { required: string[] } };
  gecko_android: { strict_min_version: string };
};

// The installed Firefox ESR on the maintainer laptop (Firefox 153.5.1esr).
const KNOWN_ESR_MAJOR = 153;

/** Firefox match pattern: scheme://host/path, host is * or *.domain or domain. No wildcard in the TLD. */
function isValidMatchPattern(pattern: string): boolean {
  const m = pattern.match(/^(https?|\*)::?\/\/([^/]+)(\/.*)$/);
  const match = pattern.match(/^(https?|\*):\/\/([^/]+)(\/.*)$/);
  if (!m && !match) return false;
  const parsed = (match ?? m)!;
  const [, scheme, host, path] = parsed;
  if (scheme !== 'https' && scheme !== 'http' && scheme !== '*') return false;
  if (!path.startsWith('/')) return false;
  if (host === '*') return true;
  const hostname = host.startsWith('*.') ? host.slice(2) : host;
  if (hostname.includes('*')) return false;
  const labels = hostname.split('.');
  if (labels.length < 2) return false;
  return labels.every((label) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(label));
}

function builtFirefoxManifest(): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(manifest)) as Record<string, unknown>;
  copy.manifest_version = 2;
  copy.permissions = ['storage', 'tabs', 'scripting', 'alarms', 'declarativeNetRequestWithHostAccess'];
  copy.host_permissions = [...CORE_HOST_PERMISSIONS];
  const patched = withOptionalHostAccess(copy);
  delete patched.host_permissions;
  delete patched.optional_host_permissions;
  return patched;
}

describe('Firefox manifest guard', () => {
  it('all host match patterns are valid for Firefox (no wildcard TLD such as luna.amazon.*)', () => {
    const patterns = [
      ...CORE_HOST_PERMISSIONS,
      ...OPTIONAL_HOST_ORIGINS,
      ...RUNTIME_CONTENT_SCRIPT_MATCHES,
      ...ADAPTERS.flatMap((a) => a.contentMatches),
    ];
    for (const pattern of patterns) {
      expect(isValidMatchPattern(pattern), pattern).toBe(true);
      expect(pattern, pattern).not.toMatch(/\.\*\//);
    }
  });

  it('MV2 manifest keeps hosts in permissions/optional_permissions and has no MV3-only keys', () => {
    const mv2 = builtFirefoxManifest();
    expect(mv2.host_permissions).toBeUndefined();
    expect(mv2.optional_host_permissions).toBeUndefined();
    expect(mv2.action).toBeUndefined();
    expect(mv2.permissions).toEqual(expect.arrayContaining([...CORE_HOST_PERMISSIONS]));
    expect(mv2.optional_permissions).toEqual(expect.arrayContaining([...OPTIONAL_HOST_ORIGINS, 'notifications']));
    // Optional stores are never install-time hosts.
    for (const origin of OPTIONAL_HOST_ORIGINS) {
      expect(mv2.permissions).not.toContain(origin);
    }
  });

  it('MV2 manifest keeps background as scripts and browser_action untouched', () => {
    const sample = withOptionalHostAccess({
      manifest_version: 2,
      background: { scripts: ['background.js'] },
      browser_action: { default_popup: 'popup.html' },
      permissions: ['storage'],
      host_permissions: [...CORE_HOST_PERMISSIONS],
    });
    expect(sample.background).toEqual({ scripts: ['background.js'] });
    expect(sample.browser_action).toEqual({ default_popup: 'popup.html' });
    expect(sample.permissions).toContain('storage');
    expect(sample.host_permissions).toBeUndefined();
    expect(builtFirefoxManifest().host_permissions).toBeUndefined();
  });

  it('minimum Firefox version is at or below the installed ESR and supports the declared settings', () => {
    const geckoMajor = Number(settings.gecko.strict_min_version.split('.')[0]);
    const androidMajor = Number(settings.gecko_android.strict_min_version.split('.')[0]);
    expect(geckoMajor).toBeGreaterThanOrEqual(140); // data_collection_permissions support
    expect(geckoMajor).toBeLessThanOrEqual(KNOWN_ESR_MAJOR);
    expect(androidMajor).toBeGreaterThanOrEqual(142);
    expect(androidMajor).toBeLessThanOrEqual(KNOWN_ESR_MAJOR);
    let installed = KNOWN_ESR_MAJOR;
    try {
      const out = execFileSync('firefox', ['--version'], { encoding: 'utf8' });
      const m = out.match(/(\d+)\./);
      if (m) installed = Number(m[1]);
    } catch {
      // Firefox is not installed in this environment; use the known ESR value.
    }
    expect(geckoMajor).toBeLessThanOrEqual(installed);
    expect(androidMajor).toBeLessThanOrEqual(installed);
  });

  it('gecko id is fixed and data collection is declared as none', () => {
    expect(settings.gecko.id).toMatch(/^\{[0-9a-f-]{36}\}$/);
    expect(settings.gecko.data_collection_permissions.required).toEqual(['none']);
  });
});

describe('Firefox MV2 runtime content scripts', () => {
  afterEach(() => {
    resetFirefoxRegistrationsForTest();
    fakeBrowser.reset();
  });

  it('registers through browser.contentScripts.register when browser.scripting is absent', async () => {
    fakeBrowser.reset();
    const b = browser as unknown as Record<string, unknown>;
    const originalScripting = b.scripting;
    Object.defineProperty(b, 'scripting', { value: undefined, configurable: true });
    const unregister = vi.fn(async () => {});
    interface RegisterOptions {
      js: { file: string }[];
      matches: string[];
      runAt?: string;
      allFrames?: boolean;
    }
    const register = vi.fn(async (_options: RegisterOptions) => ({ unregister }));
    b.contentScripts = { register };
    vi.spyOn(browser.permissions, 'getAll').mockImplementation(
      async () => ({ origins: ['https://www.gog.com/*'], permissions: [] }) as never,
    );
    try {
      await Promise.all([syncRuntimeContentScripts(), syncRuntimeContentScripts()]);
      const gogCall = register.mock.calls.find((c) => c[0].matches.includes('https://www.gog.com/*'));
      expect(gogCall).toBeTruthy();
      expect(gogCall?.[0].js).toEqual([{ file: 'content-scripts/gog.js' }]);
      expect(gogCall?.[0].runAt).toBe('document_idle');
      // A second sync with the same permissions does not re-register.
      await syncRuntimeContentScripts();
      const gogCalls = register.mock.calls.filter((c) => c[0].matches.includes('https://www.gog.com/*'));
      expect(gogCalls.length).toBe(1);
      // Revoking the permission unregisters the script.
      vi.spyOn(browser.permissions, 'getAll').mockImplementation(
        async () => ({ origins: [], permissions: [] }) as never,
      );
      await syncRuntimeContentScripts();
      expect(unregister).toHaveBeenCalled();
    } finally {
      Object.defineProperty(b, 'scripting', { value: originalScripting, configurable: true });
      delete b.contentScripts;
    }
  });

  it('S-04: never injects primegaming content script on www.amazon.com/*', () => {
    const reg = registrationFor('primegaming', new Set(ACCESS_GROUP_ORIGINS.primeGaming));
    expect(reg?.matches).toEqual(['https://gaming.amazon.com/*', 'https://luna.amazon.com/*']);
    expect(reg?.matches).not.toContain('https://www.amazon.com/*');
  });

  it('S-07 & S-19: preserves registrations when permissions.getAll or unregister fails', async () => {
    fakeBrowser.reset();
    const b = browser as unknown as Record<string, unknown>;
    const originalScripting = b.scripting;
    Object.defineProperty(b, 'scripting', { value: undefined, configurable: true });
    const unregister = vi.fn<() => Promise<void>>(async () => {
      throw new Error('temporary ipc error');
    });
    const register = vi.fn(async () => ({ unregister }));
    b.contentScripts = { register };
    const getAll = vi.spyOn(browser.permissions, 'getAll').mockImplementation(
      async () => ({ origins: ['https://www.gog.com/*'], permissions: [] }) as never,
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await syncRuntimeContentScripts();
      expect(register).toHaveBeenCalledTimes(1);

      getAll.mockRejectedValueOnce(new Error('permissions unavailable'));
      expect(await grantedOptionalOrigins()).toBeNull();
      await syncRuntimeContentScripts();
      expect(unregister).not.toHaveBeenCalled();

      getAll.mockImplementation(async () => ({ origins: [], permissions: [] }) as never);
      await syncRuntimeContentScripts();
      expect(unregister).toHaveBeenCalledTimes(1);

      // Handle is retained after transient unregister failure so next sync retries unregister.
      unregister.mockResolvedValueOnce(undefined);
      await syncRuntimeContentScripts();
      expect(unregister).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
      Object.defineProperty(b, 'scripting', { value: originalScripting, configurable: true });
      delete b.contentScripts;
    }
  });

  it('S-07 & S-19: MV3 uses updateContentScripts and aborts on permissions.getAll failure', async () => {
    fakeBrowser.reset();
    const getRegistered = vi.fn(async () => [
      { id: 'lootclaimer-gog', js: ['content-scripts/gog.js'], matches: ['https://www.gog.com/*'], runAt: 'document_idle', allFrames: false },
    ]);
    const unregister = vi.fn(async () => {});
    const update = vi.fn(async () => {});
    const register = vi.fn(async () => {});
    const b = browser as unknown as Record<string, unknown>;
    const originalScripting = b.scripting;
    Object.defineProperty(b, 'scripting', {
      value: { getRegisteredContentScripts: getRegistered, unregisterContentScripts: unregister, updateContentScripts: update, registerContentScripts: register },
      configurable: true,
    });
    const getAll = vi.spyOn(browser.permissions, 'getAll').mockRejectedValueOnce(new Error('boom'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await syncRuntimeContentScripts();
      expect(unregister).not.toHaveBeenCalled();
      expect(getRegistered).not.toHaveBeenCalled();

      getAll.mockImplementation(async () => ({ origins: ['https://www.gog.com/*', 'https://www.indiegala.com/*', 'https://freebies.indiegala.com/*'], permissions: [] }) as never);
      await syncRuntimeContentScripts();
      expect(register).toHaveBeenCalledTimes(1);
      // Force updateContentScripts branch by changing stored matches for gog.
      getRegistered.mockResolvedValueOnce([
        { id: 'lootclaimer-gog', js: ['content-scripts/gog.js'], matches: ['https://old.example/*'], runAt: 'document_idle', allFrames: false },
      ]);
      getAll.mockImplementation(async () => ({ origins: ['https://www.gog.com/*'], permissions: [] }) as never);
      await syncRuntimeContentScripts();
      expect(update).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
      Object.defineProperty(b, 'scripting', { value: originalScripting, configurable: true });
    }
  });
});
