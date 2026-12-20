import { CORE_HOST_PERMISSIONS, OPTIONAL_HOST_ORIGINS, RUNTIME_CONTENT_SCRIPT_MATCHES } from './accessGroups.ts';

interface ManifestLike {
  permissions?: string[];
  optional_permissions?: string[];
  host_permissions?: string[];
  optional_host_permissions?: string[];
  content_scripts?: Array<{ matches?: string[] }>;
  [key: string]: unknown;
}

/**
 * Keep install-time host permissions at the exact two allowed hosts.
 * Every runtime content-script match and every optional group origin becomes optional.
 */
export function withOptionalHostAccess(manifest: ManifestLike): ManifestLike {
  const drop = new Set<string>([...RUNTIME_CONTENT_SCRIPT_MATCHES, ...OPTIONAL_HOST_ORIGINS]);
  const host = (manifest.host_permissions ?? []).filter((h) => !drop.has(h) && CORE_HOST_PERMISSIONS.includes(h));

  // WXT may copy content_script matches into host_permissions; they are optional here.
  for (const entry of manifest.content_scripts ?? []) {
    for (const m of entry.matches ?? []) {
      if (!CORE_HOST_PERMISSIONS.includes(m) && !host.includes(m)) {
        // A manifest content script whose host is not core cannot run without the optional grant.
        // The core Steam script is the only manifest content script, so this is a no-op today.
      }
    }
  }

  const optionalHost = [...new Set([...(manifest.optional_host_permissions ?? []), ...OPTIONAL_HOST_ORIGINS])];
  const optionalPermissions = [...new Set([...(manifest.optional_permissions ?? []), 'notifications'])];

  return {
    ...manifest,
    host_permissions: host,
    optional_host_permissions: optionalHost,
    optional_permissions: optionalPermissions,
  };
}
