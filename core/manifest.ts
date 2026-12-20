import { CORE_HOST_PERMISSIONS, OPTIONAL_HOST_ORIGINS, RUNTIME_CONTENT_SCRIPT_MATCHES } from './accessGroups.ts';

interface ManifestLike {
  permissions?: string[];
  optional_permissions?: string[];
  host_permissions?: string[];
  optional_host_permissions?: string[];
  manifest_version?: number;
  content_scripts?: Array<{ matches?: string[] }>;
  [key: string]: unknown;
}

/**
 * Keep install-time host permissions at the exact two allowed hosts.
 * Every runtime content-script match and every optional group origin becomes optional.
 */
export function withOptionalHostAccess(manifest: ManifestLike): ManifestLike {
  const optionalHost = [...new Set(OPTIONAL_HOST_ORIGINS)];
  const optionalPermissions = [...new Set([...(manifest.optional_permissions ?? []), 'notifications'])];

  // Firefox MV2 keeps host patterns inside permissions (install-time) and optional_permissions (optional).
  if (manifest.manifest_version === 2) {
    const perms = manifest.permissions ?? [];
    const apiPerms = perms.filter((p) => !p.startsWith('http') && !dropPatterns().has(p));
    const nextPermissions = [...new Set([...apiPerms, ...CORE_HOST_PERMISSIONS])];
    const nextOptional = [...new Set([...optionalPermissions, ...optionalHost])];
    const copy: ManifestLike = { ...manifest, permissions: nextPermissions, optional_permissions: nextOptional };
    delete copy.host_permissions;
    delete copy.optional_host_permissions;
    return copy;
  }

  const drop = new Set<string>([...RUNTIME_CONTENT_SCRIPT_MATCHES, ...OPTIONAL_HOST_ORIGINS]);
  const host = (manifest.host_permissions ?? []).filter((h) => !drop.has(h) && CORE_HOST_PERMISSIONS.includes(h));
  return {
    ...manifest,
    host_permissions: host,
    optional_host_permissions: optionalHost,
    optional_permissions: optionalPermissions,
  };
}

function dropPatterns(): Set<string> {
  return new Set<string>([...RUNTIME_CONTENT_SCRIPT_MATCHES, ...OPTIONAL_HOST_ORIGINS]);
}
