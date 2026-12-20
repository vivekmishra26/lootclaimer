// Extensibility proof for Phase 9: the commit that added itch.io may only touch the
// adapter folder, its entrypoint, the registry, the optional permission group, tests, docs and scripts.
// Usage: node scripts/assert-extensible.mjs [commit]   (default: HEAD)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const commit = process.argv[2] ?? 'HEAD';

const ALLOWED = [
  /^adapters\/itch\//,
  /^entrypoints\/itch\.content\.ts$/,
  /^core\/registry\.ts$/,
  /^core\/accessGroups\.ts$/,
  /^tests\//,
  /^docs\//,
  /^scripts\/assert-extensible\.mjs$/,
  /^release\/permissions-snapshot\.json$/,
];

const files = execFileSync('git', ['diff', '--name-only', `${commit}~1`, commit], { encoding: 'utf8' })
  .split('\n')
  .map((f) => f.trim())
  .filter(Boolean);

const violations = files.filter((f) => !ALLOWED.some((re) => re.test(f)));
if (violations.length > 0) {
  console.error('[assert-extensible] FAIL: these files are outside the allowed adapter path:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

// The new store must be reachable through the registry, not hardcoded elsewhere.
const registry = readFileSync('core/registry.ts', 'utf8');
if (!/itchAdapter/.test(registry)) {
  console.error('[assert-extensible] FAIL: core/registry.ts does not list the itch adapter');
  process.exit(1);
}

const adapterDir = execFileSync('git', ['diff', '--name-only', `${commit}~1`, commit, '--', 'adapters/itch'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);
if (adapterDir.length === 0) {
  console.error('[assert-extensible] FAIL: no files under adapters/itch were added in this commit');
  process.exit(1);
}

console.log(`[assert-extensible] OK: ${files.length} files changed, all inside allowed paths:`);
for (const f of files) console.log(`  - ${f}`);
