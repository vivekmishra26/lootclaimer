// Static validation of .github/workflows/, .github/FUNDING.yml and README badges.
// Usage: node scripts/check-workflows.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yaml from 'js-yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wfDir = resolve(root, '.github/workflows');
const problems = [];
const fail = (msg) => problems.push(msg);

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const npmScripts = new Set(Object.keys(pkg.scripts ?? {}));
const nvmrc = readFileSync(resolve(root, '.nvmrc'), 'utf8').trim();

// Values expected per workflow: allowed write scopes and required concurrency.
const EXPECTED = {
  'release.yml': { write: ['contents'], concurrency: true },
  'canary.yml': { write: ['issues'], concurrency: false },
  'pages.yml': { write: ['pages', 'id-token'], concurrency: true },
  'checks.yml': { write: [], concurrency: false },
  'codeql.yml': { write: ['security-events'], concurrency: false },
  'labeler.yml': { write: ['pull-requests'], concurrency: false },
};

function collectUses(node, out) {
  if (Array.isArray(node)) {
    for (const item of node) collectUses(item, out);
  } else if (node && typeof node === 'object') {
    if (typeof node.uses === 'string') out.push(node.uses);
    for (const value of Object.values(node)) collectUses(value, out);
  }
  return out;
}

function collectRuns(node, out) {
  if (Array.isArray(node)) {
    for (const item of node) collectRuns(item, out);
  } else if (node && typeof node === 'object') {
    if (typeof node.run === 'string') out.push(node.run);
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'run') collectRuns(value, out);
    }
  }
  return out;
}

function collectSteps(node, out = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectSteps(item, out);
  } else if (node && typeof node === 'object') {
    for (const value of Object.values(node)) collectSteps(value, out);
  }
  if (node && typeof node === 'object' && !Array.isArray(node)) {
    if (node.uses || node.run) out.push(node);
  }
  return out;
}

const files = readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f)).sort();
for (const expected of Object.keys(EXPECTED)) {
  if (!files.includes(expected)) fail(`missing workflow ${expected}`);
}

for (const file of files) {
  const rel = `.github/workflows/${file}`;
  const text = readFileSync(join(wfDir, file), 'utf8');
  let doc;
  try {
    doc = yaml.load(text);
  } catch (err) {
    fail(`${rel}: YAML parse error: ${err.message}`);
    continue;
  }
  if (!doc || typeof doc !== 'object') {
    fail(`${rel}: empty workflow`);
    continue;
  }
  const triggers = doc.on ?? doc.true;
  if (!triggers) fail(`${rel}: missing on: trigger`);

  // uses: actions pinned to a major version, a full SHA or a local path.
  for (const use of collectUses(doc, [])) {
    if (use.startsWith('./')) continue;
    const ref = use.split('@')[1] ?? '';
    if (!/^[0-9a-f]{40}$/.test(ref) && !/^v?\d+$/.test(ref)) {
      fail(`${rel}: action "${use}" is not pinned to a major version or a full commit SHA`);
    }
    if (/^docker:\/\//.test(use)) fail(`${rel}: docker action "${use}" is not pinned`);
  }

  // setup-node must take the Node version from .nvmrc.
  for (const step of collectSteps(doc, [])) {
    if (typeof step.uses === 'string' && step.uses.startsWith('actions/setup-node@')) {
      const withNode = step.with ?? {};
      if (withNode['node-version-file'] !== '.nvmrc') fail(`${rel}: setup-node must use node-version-file: .nvmrc (got ${JSON.stringify(withNode['node-version-file'])})`);
      if (withNode['node-version'] && withNode['node-version'] !== nvmrc) fail(`${rel}: setup-node node-version does not match .nvmrc (${nvmrc})`);
    }
  }

  // Referenced npm scripts and node scripts must exist.
  for (const run of collectRuns(doc, [])) {
    for (const m of run.matchAll(/\bnpm run ([a-zA-Z0-9:_-]+)/g)) {
      if (!npmScripts.has(m[1])) fail(`${rel}: npm script "${m[1]}" is not defined in package.json`);
    }
    for (const m of run.matchAll(/\bnode (scripts\/[a-zA-Z0-9_./-]+\.mjs)/g)) {
      if (!existsSync(resolve(root, m[1]))) fail(`${rel}: script ${m[1]} does not exist`);
    }
  }

  // Secrets: only GITHUB_TOKEN / github.token.
  for (const m of text.matchAll(/\bsecrets\.([A-Za-z0-9_]+)/g)) {
    if (m[1] !== 'GITHUB_TOKEN') fail(`${rel}: uses secret ${m[1]}; only GITHUB_TOKEN is allowed`);
  }

  // Permissions: least privilege per workflow.
  const perms = doc.permissions;
  const expected = EXPECTED[file];
  if (expected) {
    if (!perms || typeof perms !== 'object') {
      fail(`${rel}: missing explicit permissions block`);
    } else {
      const writes = Object.entries(perms)
        .filter(([, level]) => level === 'write')
        .map(([scope]) => scope)
        .sort();
      const wantWrites = [...expected.write].sort();
      if (JSON.stringify(writes) !== JSON.stringify(wantWrites)) {
        fail(`${rel}: write permissions are [${writes.join(', ')}], expected [${wantWrites.join(', ')}]`);
      }
      for (const [scope, level] of Object.entries(perms)) {
        if (!['read', 'write', 'none'].includes(level)) fail(`${rel}: permission ${scope} has unexpected level ${level}`);
      }
    }
    if (expected.concurrency && !doc.concurrency) fail(`${rel}: missing concurrency group`);
    if (expected.concurrency) {
      const group = doc.concurrency?.group ?? doc.concurrency;
      if (typeof group !== 'string' || group.length === 0) fail(`${rel}: concurrency group is empty`);
    }
  }
}

// release.yml must not depend on a committed dist/ folder.
const releaseText = readFileSync(join(wfDir, 'release.yml'), 'utf8');
if (/git add|git commit/.test(releaseText)) fail('.github/workflows/release.yml: release job must not commit to the repository');
if (!/npm run release/.test(releaseText)) fail('.github/workflows/release.yml: release job must run npm run release');

// pages.yml must publish only site/.
const pagesText = readFileSync(join(wfDir, 'pages.yml'), 'utf8');
if (!/upload-pages-artifact@v\d+[\s\S]*?path:\s*site\b/.test(pagesText)) {
  fail('.github/workflows/pages.yml: must upload path: site');
}
if (/path:\s*\.(?:\s|$)/.test(pagesText)) fail('.github/workflows/pages.yml: must not upload the repository root');

// FUNDING.yml.
const fundingText = readFileSync(resolve(root, '.github/FUNDING.yml'), 'utf8');
const funding = yaml.load(fundingText);
if (JSON.stringify(Object.keys(funding ?? {}).sort()) !== JSON.stringify(['buy_me_a_coffee', 'github'])) {
  fail('.github/FUNDING.yml must contain exactly github and buy_me_a_coffee');
}
if (JSON.stringify(funding?.github) !== JSON.stringify(['vivekmishra26'])) fail('.github/FUNDING.yml github must be [vivekmishra26]');
if (funding?.buy_me_a_coffee !== 'vivek.mishra') fail('.github/FUNDING.yml buy_me_a_coffee must be vivek.mishra');

// README badges.
const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
const badgeUrls = [
  ...[...readme.matchAll(/!\[[^\]]*\]\((https:\/\/img\.shields\.io\/[^)\s]+)\)/g)].map((m) => m[1]),
  ...[...readme.matchAll(/src="(https:\/\/img\.shields\.io\/[^"]+)"/g)].map((m) => m[1]),
];
if (badgeUrls.length === 0) fail('README.md: no badges found');
for (const raw of badgeUrls) {
  const url = raw.replace(/&amp;/g, '&');
  const workflow = url.match(/shields\.io\/github\/actions\/workflow\/status\/([^/]+)\/([^/?]+)/);
  if (workflow) {
    if (workflow[1] !== 'vivekmishra26' || workflow[2] !== 'lootclaimer') fail(`README.md: CI badge does not point at vivekmishra26/lootclaimer: ${url}`);
    const branch = url.match(/[?&]branch=([^&]+)/)?.[1];
    if (branch !== 'main') fail(`README.md: CI badge must target branch main: ${url}`);
    if (!/checks\.yml$/.test(workflow[2]) && !url.includes('checks.yml')) fail(`README.md: CI badge must target checks.yml: ${url}`);
  }
  if (/github\/v\/release\//.test(url) && !url.includes('/vivekmishra26/lootclaimer')) {
    fail(`README.md: release badge does not point at the repository: ${url}`);
  }
  if (/store|chrome\.google|addons\.mozilla|microsoft/i.test(raw)) fail(`README.md: badge points at a store listing that does not exist: ${url}`);
}
if (!/shields\.io\/github\/actions\/workflow\/status\/vivekmishra26\/lootclaimer\/checks\.yml\?branch=main/.test(readme)) {
  fail('README.md: missing CI badge for checks.yml on main');
}
if (!/shields\.io\/github\/v\/release\/vivekmishra26\/lootclaimer/.test(readme)) {
  fail('README.md: missing release badge for vivekmishra26/lootclaimer');
}

// Site absolute URLs (pages.yml deployment domain).
const siteUrl = 'https://vivekmishra26.github.io/lootclaimer/';
const siteHtml = readFileSync(resolve(root, 'site/index.html'), 'utf8');
if (!siteHtml.includes(`og:url" content="${siteUrl}"`)) fail(`site/index.html: og:url must be ${siteUrl}`);
for (const m of siteHtml.matchAll(/content="(https:\/\/vivekmishra26\.github\.io[^"]*)"/g)) {
  if (!m[1].startsWith(siteUrl)) fail(`site/index.html: Pages URL outside ${siteUrl}: ${m[1]}`);
}

if (problems.length > 0) {
  console.error(`[check-workflows] FAIL: ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`[check-workflows] OK: ${files.length} workflows parsed, actions pinned, npm scripts and node scripts exist, Node from .nvmrc, least-privilege permissions, no extra secrets, concurrency on pages and release, FUNDING.yml exact, README badges valid`);
