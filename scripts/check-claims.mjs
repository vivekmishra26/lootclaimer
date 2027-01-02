// Truth audit for docs, listings and the changelog.
// Usage: node scripts/check-claims.mjs
// Rules:
//  1. No positive "verified" claim outside the STATUS.md legend. Negated forms ("not verified",
//     "could not be verified") are allowed. Fenced code and inline code are ignored.
//  2. No line says a store "works" without a status qualifier from docs/STATUS.md.
//  3. A CHANGELOG bullet that introduces a store adapter must match the version where the
//     adapter folder first appeared in git history. Unprovable bullets are logged, not failed.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const notes = [];

const SKIP_DIRS = new Set(['node_modules', 'dist', '.wxt', '.git', 'coverage', 'test-results', 'playwright-report', 'release', 'tests']);
const EXT = new Set(['.md', '.yml', '.yaml', '.html', '.json', '.txt']);

function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    if (SKIP_DIRS.has(name)) continue;
    const rel = dir ? `${dir}/${name}` : name;
    const full = join(root, rel);
    if (statSync(full).isDirectory()) walk(rel, out);
    else if (EXT.has(extname(name)) || name === 'LICENSE') out.push(rel);
  }
  return out;
}

function stripCode(text) {
  return text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
}

const files = walk('').filter((rel) => rel !== 'package-lock.json' && rel !== 'site/stores.json');
const STORE_WORDS = ['Epic', 'Steam', 'GOG', 'IndieGala', 'Prime Gaming', 'itch.io'];
const STATUS_QUALIFIER = /fixture-tested|awaiting signed-in verification|signed-in tested|signed-in verification is still pending|signed out|not yet|still pending/i;

// --- rule 1: no positive "verified" claim ---
const NEGATED_VERIFIED = /\b(?:not|never|no|without|un|could not be|couldn't be|can ?not be|isn't|is not)\s*(?:been\s+|yet\s+|be\s+)?verified\b|\bunverified\b/i;
for (const rel of files) {
  const raw = readFileSync(join(root, rel), 'utf8');
  const text = stripCode(raw);
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    // Contributor process language is not a claim of store verification.
    const line = lines[i].replace(/\bverified phases\b/gi, 'phases');
    if (!/\bverified\b/i.test(line)) continue;
    if (NEGATED_VERIFIED.test(line)) continue;
    problems.push(`${rel}:${i + 1}: positive "verified" claim without negation: ${line.trim().slice(0, 120)}`);
  }
}

// --- rule 2: no unqualified "works" claim about a store ---
for (const rel of files) {
  if (!/\.(md|html|txt)$/.test(rel)) continue;
  const text = stripCode(readFileSync(join(root, rel), 'utf8'));
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!/\b(works|working)\b/i.test(line)) continue;
    const namesStore = STORE_WORDS.some((w) => new RegExp(`\\b${w.replace('.', '\\.')}\\b`, 'i').test(line));
    if (!namesStore) continue;
    if (STATUS_QUALIFIER.test(line)) continue;
    problems.push(`${rel}:${i + 1}: says a store works without the STATUS.md status: ${line.trim().slice(0, 120)}`);
  }
}

// --- rule 3: CHANGELOG store adapter attribution against git history ---
const STORE_ADAPTERS = [
  { id: 'epic', dir: 'adapters/epic', re: /\bEpic\b/i },
  { id: 'steam', dir: 'adapters/steam', re: /\bSteam\b/i },
  { id: 'gog', dir: 'adapters/gog', re: /\bGOG\b/ },
  { id: 'indiegala', dir: 'adapters/indiegala', re: /\bIndieGala\b/i },
  { id: 'prime', dir: 'adapters/primegaming', re: /\bPrime Gaming\b/i },
  { id: 'itch', dir: 'adapters/itch', re: /\bitch\.io\b/i },
];

function git(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

function isAncestor(a, b) {
  if (!a || !b) return null;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', a, b], { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const versionSections = [];
let current = null;
for (const line of changelog.split('\n')) {
  const m = line.match(/^## \[(\d+\.\d+\.\d+)\]/);
  if (m) {
    current = { version: m[1], bullets: [] };
    versionSections.push(current);
    continue;
  }
  if (/^## \[/.test(line)) {
    current = null;
    continue;
  }
  const b = line.match(/^- (.+)$/);
  if (b && current) current.bullets.push(b[1]);
}

// First commit where the version became 1.1.0 in config/brand.ts marks the start of the 1.1.0 work.
const bumpLine = git(['log', '--reverse', '--format=%H', '-S', "PRODUCT_VERSION = '1.1.0'", '--', 'config/brand.ts']).split('\n')[0];

const firstCommitCache = new Map();
function adapterFirstCommit(dir) {
  if (firstCommitCache.has(dir)) return firstCommitCache.get(dir);
  if (!existsSync(join(root, dir))) {
    firstCommitCache.set(dir, '');
    return '';
  }
  const commit = git(['log', '--reverse', '--format=%H', '--', dir]).split('\n')[0];
  firstCommitCache.set(dir, commit);
  return commit;
}

let checkedBullets = 0;
let unprovableBullets = 0;
if (!bumpLine) {
  notes.push('CHANGELOG version check: git history for the 1.1.0 bump is not available in this clone; bullets logged, not failed');
}
for (const section of versionSections) {
  const [major, minor] = section.version.split('.').map(Number);
  const is110OrLater = major > 1 || (major === 1 && minor >= 1);
  for (const bullet of section.bullets) {
    const introducesAdapter = /\b(adapter|adapters)\b/i.test(bullet);
    for (const store of STORE_ADAPTERS) {
      if (!store.re.test(bullet)) continue;
      if (!introducesAdapter) {
        unprovableBullets += 1;
        notes.push(`CHANGELOG ${section.version}: bullet names ${store.id} without an adapter change claim; context only`);
        continue;
      }
      const first = adapterFirstCommit(store.dir);
      if (!bumpLine || !first) {
        unprovableBullets += 1;
        notes.push(`CHANGELOG ${section.version}: cannot prove ${store.id} adapter timing from git history`);
        continue;
      }
      checkedBullets += 1;
      // The adapter existed before the 1.1.0 work if its first commit is the bump commit or an ancestor of it.
      const existedBefore110 = first === bumpLine || isAncestor(first, `${bumpLine}^`);
      if (is110OrLater && first !== bumpLine && existedBefore110 === true) {
        problems.push(`CHANGELOG ${section.version}: claims ${store.id} adapter work, but ${store.dir} first appeared in ${first.slice(0, 7)} before the 1.1.0 bump ${bumpLine.slice(0, 7)}`);
      } else if (!is110OrLater && existedBefore110 === false) {
        problems.push(`CHANGELOG ${section.version}: lists ${store.id} adapter, but ${store.dir} first appeared in ${first.slice(0, 7)} after ${section.version}`);
      }
    }
  }
}

for (const note of notes) console.log(`[check-claims] note: ${note}`);
if (problems.length > 0) {
  console.error(`[check-claims] FAIL: ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(
  `[check-claims] OK: ${files.length} files scanned for verified/works claims; ${checkedBullets} adapter bullets checked against git history, ${unprovableBullets} context bullets logged`,
);
