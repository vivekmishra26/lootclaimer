// Verifies the release packages in dist/ without touching the working tree.
// Usage: node scripts/verify-release.mjs
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, rmSync, statSync as size } from 'node:fs';
import { createHash as hash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const version = pkg.version;
const dist = join(root, 'dist');
const problems = [];
const check = (cond, msg) => { if (!cond) problems.push(msg); };

const zips = [`lootclaimer-${version}-chrome.zip`, `lootclaimer-${version}-firefox.zip`, `lootclaimer-${version}-sources.zip`];
for (const z of zips) check(existsSync(join(dist, z)), `missing ${z}`);

// No older-version zips remain.
const otherZips = readdirSync(dist).filter((n) => /^lootclaimer-.*\.zip$/.test(n) && !zips.includes(n));
check(otherZips.length === 0, `old zips still in dist: ${otherZips.join(', ')}`);

if (problems.length === 0) {
  // SHA256SUMS.txt matches.
  const sums = readFileSync(join(dist, 'SHA256SUMS.txt'), 'utf8').trim().split('\n');
  for (const line of sums) {
    const [expected, name] = line.split(/\s+/);
    const actual = createHash('sha256').update(readFileSync(join(dist, name))).digest('hex');
    check(expected === actual, `sha256 mismatch for ${name}`);
  }
  check(sums.length === 3, `SHA256SUMS.txt has ${sums.length} lines, expected 3`);

  const work = mkdtempSync(join(tmpdir(), 'lootclaimer-verify-'));
  try {
    // Extension packages.
    for (const [name, manifestVersion] of [[`lootclaimer-${version}-chrome.zip`, 3], [`lootclaimer-${version}-firefox.zip`, 2]]) {
      const zipPath = join(dist, name);
      const mb = size(zipPath).size / (1024 * 1024);
      check(mb < 2, `${name} is ${mb.toFixed(2)} MB (limit 2 MB)`);
      const out = join(work, name.replace('.zip', ''));
      execFileSync('unzip', ['-q', zipPath, '-d', out]);
      const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
      check(manifest.version === version, `${name}: manifest version ${manifest.version} != ${version}`);
      check(manifest.manifest_version === manifestVersion, `${name}: manifest_version ${manifest.manifest_version} != ${manifestVersion}`);
      check(Boolean(manifest.homepage_url), `${name}: homepage_url missing`);
      for (const icon of ['16', '32', '48', '96', '128']) {
        check(Boolean(manifest.icons?.[icon]), `${name}: manifest icon ${icon} missing`);
        check(existsSync(join(out, 'icon', `${icon}.png`)), `${name}: icon/${icon}.png missing`);
      }
      check(existsSync(join(out, 'LICENSE')), `${name}: LICENSE missing`);

      const allFiles = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).split('\n').filter(Boolean);
      const popupCode = allFiles.filter(f => f.endsWith('.js')).map(f => readFileSync(join(out, f), 'utf8')).join('\n');
      check(popupCode.includes('Raw HTML is disabled in LootClaimer'), `${name}: missing raw HTML guard`);
      check(!/\.innerHTML\s*=\s*[a-zA-Z_$]/.test(popupCode), `${name}: dynamic raw HTML assignment`);
      const maps = allFiles.filter((f) => f.endsWith('.map'));
      check(maps.length === 0, `${name}: contains source maps: ${maps.slice(0, 3).join(', ')}`);
      const tests = allFiles.filter((f) => /(^|\/)(tests?|fixtures?)\//.test(f));
      check(tests.length === 0, `${name}: contains test or fixture files: ${tests.slice(0, 3).join(', ')}`);
      console.log(`${name}: ${mb.toFixed(2)} MB, ${allFiles.length} files, manifest ${manifest.version}, icons OK, LICENSE OK`);
    }

    // Sources package.
    const sources = join(dist, `lootclaimer-${version}-sources.zip`);
    const srcFiles = execFileSync('unzip', ['-Z1', sources], { encoding: 'utf8' }).split('\n').filter(Boolean);
    for (const needed of ['LICENSE', 'README.md', 'docs/BUILDING.md', 'package-lock.json', 'wxt.config.ts']) {
      check(srcFiles.some((f) => f.endsWith(`/${needed}`)), `sources zip missing ${needed}`);
    }
    check(!srcFiles.some((f) => f.includes('node_modules/')), 'sources zip contains node_modules');
    console.log(`${sources.split('/').pop()}: ${srcFiles.length} files, LICENSE + README + BUILDING present`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (problems.length > 0) {
  console.error('[verify-release] FAIL:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`[verify-release] OK: LootClaimer ${version} packages verified`);
