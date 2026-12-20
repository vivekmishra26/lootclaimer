// Compare the freshly built manifests with the saved 1.0.0 baseline.
// Allowed differences: version, homepage_url, icons. Everything else must match.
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
  const before = baseline[browser];
  const after = JSON.parse(readFileSync(currentPaths[browser], 'utf8'));
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  console.log(`\n[${browser}] ${before.version} -> ${after.version}`);

  let differences = 0;
  for (const key of keys) {
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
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
  for (const key of ['permissions', 'optional_permissions', 'host_permissions', 'optional_host_permissions', 'content_scripts', 'browser_specific_settings']) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      console.error(`  FAIL protected key changed: ${key}`);
      failed = true;
    }
  }
}

if (failed) {
  console.error('\n[diff-manifest] FAILED');
  process.exit(1);
}
console.log('\n[diff-manifest] OK: only version, homepage_url and icons differ from 1.0.0');
