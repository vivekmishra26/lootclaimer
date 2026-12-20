// Compare built manifests with the reviewed permission snapshot.
// Fails when a build adds an install-time permission or host, or changes optional groups unexpectedly.
// Usage: node scripts/permission-diff.mjs dist/chrome-mv3/manifest.json dist/firefox-mv2/manifest.json release/permissions-snapshot.json [--update]
import { readFileSync, writeFileSync } from 'node:fs';

const [, , chromePath, firefoxPath, snapshotPath, flag] = process.argv;
if (!chromePath || !firefoxPath || !snapshotPath) {
  console.error('Usage: node scripts/permission-diff.mjs <chrome manifest> <firefox manifest> <snapshot> [--update]');
  process.exit(2);
}

function hostList(m) {
  return [...new Set([...(m.host_permissions ?? []), ...(m.permissions ?? []).filter((p) => p.startsWith('http'))])].sort();
}
function apiPerms(m) {
  return [...new Set([...(m.permissions ?? []).filter((p) => !p.startsWith('http')), ...(m.optional_permissions ?? []).filter((p) => !p.startsWith('http'))])].sort();
}
function optionalHosts(m) {
  return [...new Set([...(m.optional_host_permissions ?? []), ...(m.optional_permissions ?? []).filter((p) => p.startsWith('http'))])].sort();
}

function summarize(path) {
  const m = JSON.parse(readFileSync(path, 'utf8'));
  return {
    manifestVersion: m.manifest_version,
    installHosts: hostList(m),
    apiPermissions: apiPerms(m),
    optionalHosts: optionalHosts(m),
  };
}

const current = { chrome: summarize(chromePath), firefox: summarize(firefoxPath) };

if (flag === '--update') {
  writeFileSync(snapshotPath, JSON.stringify(current, null, 2) + '\n');
  console.log('snapshot updated', snapshotPath);
  process.exit(0);
}

const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
let failed = false;

function diff(label, before, after) {
  const added = after.filter((x) => !before.includes(x));
  const removed = before.filter((x) => !after.includes(x));
  for (const a of added) {
    console.error(`[permission-diff] ${label}: ADDED ${a}`);
    failed = true;
  }
  for (const r of removed) {
    console.log(`[permission-diff] ${label}: removed ${r}`);
  }
}

for (const browser of ['chrome', 'firefox']) {
  const snap = snapshot[browser];
  const cur = current[browser];
  if (!snap) {
    console.error(`[permission-diff] snapshot has no entry for ${browser}`);
    failed = true;
    continue;
  }
  diff(`${browser}.installHosts`, snap.installHosts, cur.installHosts);
  diff(`${browser}.apiPermissions`, snap.apiPermissions, cur.apiPermissions);
  diff(`${browser}.optionalHosts`, snap.optionalHosts, cur.optionalHosts);
}

if (failed) {
  console.error('[permission-diff] FAIL: install-time permissions or optional groups changed. Review the manifest and update the snapshot with --update.');
  process.exit(1);
}
console.log('[permission-diff] OK: manifests match the reviewed permission snapshot.');
