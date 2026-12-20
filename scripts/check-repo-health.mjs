// Repository health check: required files, no placeholder strings, relative links resolve,
// URLs match the project facts, YAML parses, FUNDING.yml has exactly two entries.
// Usage: node scripts/check-repo-health.mjs
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yaml from 'js-yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];
const fail = (msg) => problems.push(msg);

const REQUIRED = [
  'README.md', 'LICENSE', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'PRIVACY.md',
  '.editorconfig', '.nvmrc', '.gitattributes', '.gitignore',
  '.github/FUNDING.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/problem-report.yml',
  '.github/ISSUE_TEMPLATE/store-changed.yml', '.github/ISSUE_TEMPLATE/feature-request.yml',
  '.github/ISSUE_TEMPLATE/new-store-request.yml', '.github/PULL_REQUEST_TEMPLATE.md', '.github/dependabot.yml',
  '.github/labeler.yml', '.github/labels.yml',
  '.github/workflows/checks.yml', '.github/workflows/canary.yml', '.github/workflows/codeql.yml',
  '.github/workflows/pages.yml', '.github/workflows/labeler.yml', '.github/workflows/release.yml',
  'docs/ARCHITECTURE.md', 'docs/ADDING_A_STORE.md', 'docs/PERMISSIONS.md', 'docs/TROUBLESHOOTING.md',
  'docs/STATUS.md', 'docs/MANUAL_QA.md', 'docs/MAINTAINER_TODO.md', 'docs/DECISIONS.md', 'docs/BUILDING.md',
  'site/index.html', 'site/style.css', 'site/stores.json',
  'store/chrome/listing.md', 'store/firefox/listing.md', 'store/firefox/reviewer-notes.md', 'store/edge/listing.md',
  'store/assets/CHECKLIST.md', 'store/SUBMISSION_STEPS.md',
];
const CONFIG_FILES = new Set(['.editorconfig', '.nvmrc', '.gitattributes', '.gitignore', 'site/stores.json']);
const STATE_ONLY = new Set(['docs/STATUS.md', 'docs/MANUAL_QA.md', 'docs/MAINTAINER_TODO.md', 'docs/DECISIONS.md']);

for (const rel of REQUIRED) {
  const file = join(root, rel);
  if (!existsSync(file)) {
    fail(`missing required file: ${rel}`);
    continue;
  }
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n').filter((l) => l.trim().length > 0).length;
  const isConfig = CONFIG_FILES.has(rel) || rel.startsWith('.github/') || rel.startsWith('site/assets/');
  if (!isConfig && !STATE_ONLY.has(rel) && lines < 15) fail(`too short (${lines} non-empty lines): ${rel}`);
}

// --- placeholder and secret scan ---
const SKIP_DIRS = new Set(['node_modules', 'dist', '.wxt', '.git', 'coverage', 'test-results', 'playwright-report', 'release', 'tests']);
const SCAN_TEXT_EXT = new Set(['.md', '.yml', '.yaml', '.ts', '.tsx', '.js', '.mjs', '.json', '.html', '.css', '.svg', '.txt']);

function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    if (SKIP_DIRS.has(name)) continue;
    const rel = dir ? `${dir}/${name}` : name;
    const full = join(root, rel);
    if (statSync(full).isDirectory()) walk(rel, out);
    else if (SCAN_TEXT_EXT.has(extname(name)) || name === '.nvmrc' || name === '.gitignore') out.push(rel);
  }
  return out;
}

const scannable = walk('').filter((rel) => rel !== 'package-lock.json' && rel !== '.gitignore' && rel !== 'scripts/check-repo-health.mjs');
const ALLOW_FILENAME = /MAINTAINER_TODO/g;
const FORBIDDEN = [
  [/\bYOUR_[A-Z_]+/, 'placeholder YOUR_*'],
  [/\bTODO\b/, 'TODO marker'],
  [/\bFIXME\b/, 'FIXME marker'],
  [/\blorem ipsum\b/i, 'lorem ipsum'],
  [/example\.com\b/i, 'example.com'],
  [/\bghp_[A-Za-z0-9]{10,}/, 'GitHub token pattern'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS key pattern'],
];
for (const rel of scannable) {
  const text = readFileSync(join(root, rel), 'utf8').replace(ALLOW_FILENAME, 'MAINTAINER_CHECKLIST');
  for (const [re, label] of FORBIDDEN) {
    if (re.test(text)) fail(`${rel}: contains ${label}`);
  }
}

// --- markdown relative links and images ---
function stripCode(text) {
  return text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
}

const mdFiles = scannable.filter((rel) => rel.endsWith('.md'));
const LINK_RE = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
for (const rel of mdFiles) {
  const text = stripCode(readFileSync(join(root, rel), 'utf8'));
  for (const match of text.matchAll(LINK_RE)) {
    const raw = match[1].trim();
    if (/^(https?:|mailto:|#)/.test(raw)) continue;
    if (raw.startsWith('<') || raw.includes('${')) continue;
    const target = raw.split('#')[0].split('?')[0];
    if (!target) continue;
    const resolved = target.startsWith('/') ? join(root, target) : resolve(dirname(join(root, rel)), target);
    if (!existsSync(resolved)) fail(`${rel}: broken relative link "${raw}"`);
  }
}

// --- URLs must match the project facts ---
const URL_RE = /https?:\/\/[^\s)"'<>`]+/g;
const EXTRA_ALLOWED_HOSTS = new Set([
  'img.shields.io', 'shields.io', 'www.contributor-covenant.org', 'contributor-covenant.org',
  'keepachangelog.com', 'semver.org', 'opensource.org', 'www.w3.org', 'www.apache.org',
  'developer.chrome.com', 'developer.mozilla.org', 'docs.github.com', 'github.com', 'buymeacoffee.com',
  'vivekmishra26.github.io', 'raw.githubusercontent.com', 'addons.mozilla.org', 'chromewebstore.google.com',
  'partner.microsoft.com', 'developer.chrome.com',
]);
const urlFiles = scannable.filter((rel) => /\.(md|yml|yaml|html|json)$/.test(rel));
const seenUrls = new Set();
for (const rel of urlFiles) {
  const text = stripCode(readFileSync(join(root, rel), 'utf8'));
  for (const match of text.matchAll(URL_RE)) {
    const raw = match[0].replace(/[.,;:]+$/, '');
    if (seenUrls.has(raw)) continue;
    seenUrls.add(raw);
    if (raw.includes('${') || raw.includes('{{')) continue;
    let url;
    try {
      url = new URL(raw);
    } catch {
      fail(`${rel}: malformed URL ${raw}`);
      continue;
    }
    const host = url.hostname.toLowerCase();
    if (host === 'github.com' || host === 'raw.githubusercontent.com') {
      const githubRootOk = url.pathname === '/' || url.pathname === '/new';
      if (!url.pathname.startsWith('/vivekmishra26') && !githubRootOk) fail(`${rel}: GitHub URL is not under vivekmishra26: ${raw}`);
    } else if (host === 'buymeacoffee.com') {
      if (url.pathname !== '/vivek.mishra' && url.pathname !== '/vivek.mishra/') fail(`${rel}: BMC URL is not vivek.mishra: ${raw}`);
    } else if (host === 'img.shields.io' || host === 'shields.io') {
      if (!raw.includes('vivekmishra26/lootclaimer') && !/badge\//.test(raw)) fail(`${rel}: badge URL does not point at the repo: ${raw}`);
    } else if (host === 'vivekmishra26.github.io') {
      if (!url.pathname.startsWith('/lootclaimer')) fail(`${rel}: Pages URL is not under /lootclaimer: ${raw}`);
    } else if (!EXTRA_ALLOWED_HOSTS.has(host)) {
      fail(`${rel}: URL host not on the allowed list: ${raw}`);
    }
  }
}

// --- YAML files parse ---
const yamlFiles = scannable.filter((rel) => /\.(yml|yaml)$/.test(rel));
const parsedYaml = new Map();
for (const rel of yamlFiles) {
  try {
    parsedYaml.set(rel, yaml.load(readFileSync(join(root, rel), 'utf8')));
  } catch (err) {
    fail(`${rel}: YAML parse error: ${err.message}`);
  }
}

// --- FUNDING.yml exactly two entries ---
const funding = parsedYaml.get('.github/FUNDING.yml');
if (funding && typeof funding === 'object') {
  const keys = Object.keys(funding).sort();
  if (JSON.stringify(keys) !== JSON.stringify(['buy_me_a_coffee', 'github'])) {
    fail(`.github/FUNDING.yml must have exactly github and buy_me_a_coffee, got ${keys.join(', ')}`);
  }
  if (JSON.stringify(funding.github) !== JSON.stringify(['vivekmishra26'])) fail('.github/FUNDING.yml github entry must be [vivekmishra26]');
  if (funding.buy_me_a_coffee !== 'vivek.mishra' && !(Array.isArray(funding.buy_me_a_coffee) && funding.buy_me_a_coffee[0] === 'vivek.mishra')) {
    fail('.github/FUNDING.yml buy_me_a_coffee must be vivek.mishra');
  }
} else {
  fail('.github/FUNDING.yml did not parse to an object');
}

// --- extra checks once the landing page exists ---
for (const rel of ['site/index.html', 'site/style.css', 'site/stores.json', 'site/assets/logo.svg', 'site/assets/social-preview.png', 'site/assets/icon-128.png']) {
  if (existsSync(join(root, rel)) && readFileSync(join(root, rel), 'utf8').trim().length === 0) fail(`${rel}: empty file`);
}

if (problems.length > 0) {
  console.error(`[check-repo-health] FAIL: ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`[check-repo-health] OK: ${REQUIRED.length} required files, ${mdFiles.length} markdown files, ${yamlFiles.length} YAML files, ${seenUrls.size} URLs checked`);
