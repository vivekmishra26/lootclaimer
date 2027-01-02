// Compare the freshly built manifests with the saved 1.0.0 baseline.
// Allow version, homepage_url, icons, reviewed optional store hosts and Firefox minimum version increases.
// Usage: node scripts/diff-manifest.mjs [baseline.json]
import { readFileSync, existsSync } from 'node:fs';

const baselinePath = process.argv[2] ?? 'release/manifest-baseline-1.0.0.json';
const currentPaths = { chrome: 'dist/chrome-mv3/manifest.json', firefox: 'dist/firefox-mv2/manifest.json' };
const ALLOWED = new Set(['version', 'homepage_url', 'icons']);
const EXPECTED_VERSION = JSON.parse(readFileSync('package.json', 'utf8')).version;

if (!existsSync(baselinePath)) {
  console.error(`[diff-manifest] missing baseline ${baselinePath}`);
  process.exit(2);
}
const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
let failed = false;

function show(value) {
  return value === undefined ? '(absent)' : JSON.stringify(value);
}

for (const browser of ['chrome', 'firefox']) {
  const before = structuredClone(baseline[browser]);
  // Pin the reviewed optional additions in manifest order. Never relax required hosts.
  const hostKey = browser === 'chrome' ? 'optional_host_permissions' : 'optional_permissions';
  const hosts = before[hostKey];
  for (const host of ['www.fab.com', 'www.fanatical.com', 'store.ubisoft.com']) {
    const pattern = 'https://' + host + '/*';
    if (!hosts.includes(pattern)) hosts.splice(hosts.indexOf('https://api.steampowered.com/*'), 0, pattern);
  }
  if (browser === 'chrome') delete before.browser_specific_settings;
  const after = JSON.parse(readFileSync(currentPaths[browser], 'utf8'));
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  console.log(`\n[${browser}] ${before.version} -> ${after.version}`);

  let differences = 0;
  for (const key of keys) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    // Checked below with stricter rules (only strict_min_version may increase).
    if (key === 'browser_specific_settings') continue;
    differences += 1;
    const allowed = ALLOWED.has(key);
    console.log(`  ${allowed ? 'ALLOWED' : 'FAIL   '} ${key}: ${show(before[key])} -> ${show(after[key])}`);
    if (!allowed) failed = true;
  }
  if (differences === 0) console.log('  no differences');
  if (after.version !== EXPECTED_VERSION) {
    console.error(`  FAIL version is ${after.version}, expected ${EXPECTED_VERSION}`);
    failed = true;
  }
  if (after.homepage_url !== 'https://github.com/vivekmishra26/lootclaimer') {
    console.error(`  FAIL homepage_url is ${after.homepage_url}`);
    failed = true;
  }
  const icons = after.icons ?? {};
  for (const size of ['16', '32', '48', '96', '128']) {
    if (!icons[size]) {
      console.error(`  FAIL icon ${size} missing`);
      failed = true;
    }
  }
  for (const key of ['permissions', 'optional_permissions', 'host_permissions', 'optional_host_permissions', 'content_scripts']) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      console.error(`  FAIL protected key changed: ${key}`);
      failed = true;
    }
  }
  // browser_specific_settings may only change the minimum versions (Firefox fix in 1.2.0: data_collection_permissions needs Firefox 140 / Android 142).
  const beforeBss = before.browser_specific_settings ?? {};
  const afterBss = after.browser_specific_settings ?? {};
  if (JSON.stringify(beforeBss) !== JSON.stringify(afterBss)) {
    const major = (v) => Number(String(v).split('.')[0]);
    const stripMin = (o) => JSON.stringify(Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== 'strict_min_version')));
    const allowed =
      stripMin(beforeBss.gecko) === stripMin(afterBss.gecko) &&
      stripMin(beforeBss.gecko_android) === stripMin(afterBss.gecko_android) &&
      major(afterBss.gecko?.strict_min_version) >= major(beforeBss.gecko?.strict_min_version) &&
      major(afterBss.gecko_android?.strict_min_version) >= major(beforeBss.gecko_android?.strict_min_version);
    console.log(`  ${allowed ? 'ALLOWED' : 'FAIL   '} browser_specific_settings: ${show(before.browser_specific_settings)} -> ${show(after.browser_specific_settings)}`);
    if (!allowed) failed = true;
  }
}

if (failed) {
  console.error('\n[diff-manifest] FAILED');
  process.exit(1);
}
console.log('\n[diff-manifest] OK: only version, homepage_url, icons, reviewed optional hosts and Firefox metadata differ from 1.0.0');
