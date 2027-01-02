// Reproducible release build.
// Usage: npm run release   (refuses a dirty git tree)
// Output in dist/: lootclaimer-<version>-chrome.zip, -firefox.zip, -sources.zip, SHA256SUMS.txt
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, copyFileSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function run(cmd, args, opts = {}) {
  console.log(`\n$ ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { stdio: 'inherit', ...opts });
}

const status = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
if (status.length > 0) {
  console.error('[release] working tree is not clean. Commit or stash first.\n' + status);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const version = pkg.version;
const dist = join(root, 'dist');
const chromeDir = join(dist, 'chrome-mv3');
const firefoxDir = join(dist, 'firefox-mv2');

run('npm', ['run', 'compile']);
run('npm', ['test']);
run('npm', ['run', 'build']);
run('npm', ['run', 'build:firefox']);
run('npm', ['run', 'lint:firefox']);
run('node', ['scripts/diff-manifest.mjs']);
run('node', ['scripts/permission-diff.mjs', 'dist/chrome-mv3/manifest.json', 'dist/firefox-mv2/manifest.json', 'release/permissions-snapshot.json']);

// AMO and Chrome reviewers expect LICENSE inside the package.
for (const dir of [chromeDir, firefoxDir]) {
  if (!existsSync(dir)) {
    console.error(`[release] missing build output ${dir}`);
    process.exit(1);
  }
  copyFileSync(join(root, 'LICENSE'), join(dir, 'LICENSE'));
}

// Remove older packages so only the current set remains.
if (existsSync(dist)) {
  for (const name of readdirSync(dist)) {
    if (/^lootclaimer-.*\.zip$/.test(name) || name === 'SHA256SUMS.txt') {
      const full = join(dist, name);
      rmSync(full, { force: true });
      console.log(`[release] removed old artifact ${name}`);
    }
  }
}

const outputs = [
  { name: `lootclaimer-${version}-chrome.zip`, dir: chromeDir },
  { name: `lootclaimer-${version}-firefox.zip`, dir: firefoxDir },
];

for (const out of outputs) {
  const zipPath = join(dist, out.name);
  // Deterministic archive: fixed mtime for every file, sorted entry names, no extra attributes, no directory entries.
  run('find', [out.dir, '-exec', 'touch', '-t', '202601010000.00', '{}', '+']);
  const relFiles = execFileSync('find', [out.dir, '-type', 'f'], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
    .map((f) => f.slice(out.dir.length + 1))
    .sort();
  console.log(`\n$ zip -X -q -D ${zipPath} -@ (${relFiles.length} sorted files)`);
  execFileSync('zip', ['-X', '-q', '-D', zipPath, '-@'], {
    cwd: out.dir,
    input: relFiles.join('\n') + '\n',
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

const sourcesName = `lootclaimer-${version}-sources.zip`;
run('git', ['archive', '--format=zip', `--prefix=lootclaimer-${version}/`, '-o', join(dist, sourcesName), 'HEAD']);

const finalFiles = [...outputs.map((o) => o.name), sourcesName];
const lines = [];
console.log('\n[release] packages:');
for (const name of finalFiles) {
  const full = join(dist, name);
  if (!existsSync(full)) {
    console.error(`[release] expected artifact missing: ${name}`);
    process.exit(1);
  }
  const data = readFileSync(full);
  const hash = createHash('sha256').update(data).digest('hex');
  lines.push(`${hash}  ${name}`);
  const kb = (statSync(full).size / 1024).toFixed(2);
  console.log(`  ${name}  ${kb} kB  sha256 ${hash.slice(0, 16)}...`);
}
writeFileSync(join(dist, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
console.log('\n[release] wrote dist/SHA256SUMS.txt');
console.log(`[release] done: LootClaimer ${version}`);
