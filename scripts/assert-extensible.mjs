// Extensibility proof for the adapter path.
// Usage:
//   node scripts/assert-extensible.mjs <commit>  check that a commit stayed inside allowed adapter paths
//   node scripts/assert-extensible.mjs           check the Phase 9 commit (if present in history) and the current tree
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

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

const PHASE9_COMMIT = 'b68cc6b';
const arg = process.argv[2];

function hasCommit(ref) {
  try {
    execFileSync('git', ['cat-file', '-e', `${ref}^{commit}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function checkCommit(commit) {
  const files = execFileSync('git', ['diff', '--name-only', `${commit}~1`, commit], { encoding: 'utf8' })
    .split('\n')
    .map((f) => f.trim())
    .filter(Boolean);
  // Phase 9 commit also added the docs for that phase and the report; all are in ALLOWED.
  const violations = files.filter((f) => !ALLOWED.some((re) => re.test(f)));
  if (violations.length > 0) {
    console.error(`[assert-extensible] FAIL: ${commit} changed files outside the allowed adapter path:`);
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  return files;
}

// Tree consistency: every adapter directory is registered, and registry only lists adapters.
const registry = readFileSync('core/registry.ts', 'utf8');
const adapterDirs = readdirSync('adapters').filter((name) => existsSync(`adapters/${name}/index.ts`));
for (const dir of adapterDirs) {
  if (!new RegExp(`from '\\.\\./adapters/${dir}(/index)?'`).test(registry) && !new RegExp(`adapters/${dir}`).test(registry)) {
    console.error(`[assert-extensible] FAIL: adapters/${dir} is not imported in core/registry.ts`);
    process.exit(1);
  }
}
const registryLines = registry.split('\n').filter((l) => l.trim().length > 0);
if (registryLines.length > 40) {
  console.error('[assert-extensible] FAIL: core/registry.ts is growing logic; adapters must stay self-contained');
  process.exit(1);
}

if (arg) {
  const files = checkCommit(arg);
  console.log(`[assert-extensible] OK: ${arg} changed ${files.length} files, all inside allowed paths:`);
  for (const f of files) console.log(`  - ${f}`);
} else {
  if (hasCommit(PHASE9_COMMIT)) {
    const files = checkCommit(PHASE9_COMMIT);
    console.log(`[assert-extensible] OK: Phase 9 commit ${PHASE9_COMMIT} changed ${files.length} files, all inside allowed paths:`);
    for (const f of files) console.log(`  - ${f}`);
  } else {
    console.log('[assert-extensible] Phase 9 commit not in history (shallow clone); skipped commit diff');
  }
  console.log(`[assert-extensible] OK: ${adapterDirs.length} adapters in adapters/ are registered in core/registry.ts (${registryLines.length} non-empty lines)`);
}
