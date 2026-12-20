import { describe, it, expect } from 'vitest';
import config from '@/wxt.config';
import { CORE_HOST_PERMISSIONS, OPTIONAL_HOST_ORIGINS, RUNTIME_CONTENT_SCRIPT_MATCHES } from '@/core/accessGroups';
import { withOptionalHostAccess } from '@/core/manifest';
import { ADAPTERS } from '@/core/registry';
import { REPO_URL } from '@/config/links';

const manifest = (config as unknown as { manifest: Record<string, unknown> }).manifest;

describe('manifest guard', () => {
  it('install-time host_permissions are exactly the two allowed hosts', () => {
    expect(manifest.host_permissions).toEqual([...CORE_HOST_PERMISSIONS]);
    expect([...(manifest.host_permissions as string[])].sort()).toEqual(
      ['https://store-site-backend-static-ipv4.ak.epicgames.com/*', 'https://store.steampowered.com/*'].sort(),
    );
  });

  it('optional_permissions only adds notifications', () => {
    expect(manifest.optional_permissions).toEqual(['notifications']);
  });

  it('declares the exact 1.0.0 core permissions (no additions in 1.1.0)', () => {
    expect(manifest.permissions).toEqual(['storage', 'tabs', 'scripting', 'alarms', 'declarativeNetRequestWithHostAccess']);
  });

  it('sets homepage_url to the repository and keeps install-time hosts unchanged', () => {
    expect(manifest.homepage_url).toBe(REPO_URL);
    expect(manifest.host_permissions).toEqual([
      'https://store.steampowered.com/*',
      'https://store-site-backend-static-ipv4.ak.epicgames.com/*',
    ]);
  });

  it('has a fixed gecko id and reports no data collection', () => {
    const settings = manifest.browser_specific_settings as {
      gecko: { id: string; strict_min_version: string; data_collection_permissions: { required: string[] } };
    };
    expect(settings.gecko.id).toMatch(/^\{[0-9a-f-]{36}\}$/);
    expect(settings.gecko.data_collection_permissions.required).toEqual(['none']);
    expect(Number(settings.gecko.strict_min_version.split('.')[0])).toBeGreaterThanOrEqual(113);
  });

  it('moves every runtime content-script match out of install-time hosts', () => {
    const result = withOptionalHostAccess({
      host_permissions: [...CORE_HOST_PERMISSIONS, ...RUNTIME_CONTENT_SCRIPT_MATCHES, 'https://www.gog.com/*'],
    });
    expect(result.host_permissions).toEqual([...CORE_HOST_PERMISSIONS]);
    for (const match of RUNTIME_CONTENT_SCRIPT_MATCHES) {
      expect(result.optional_host_permissions).toContain(match);
    }
  });

  it('every adapter optional group origin is requestable and never install-time', () => {
    for (const adapter of ADAPTERS) {
      if (!adapter.accessGroup) continue;
      const origins = OPTIONAL_HOST_ORIGINS.filter((o) => adapter.contentMatches.includes(o));
      expect(origins.length).toBeGreaterThan(0);
      for (const origin of OPTIONAL_HOST_ORIGINS) {
        expect(CORE_HOST_PERMISSIONS).not.toContain(origin);
      }
    }
  });
});
