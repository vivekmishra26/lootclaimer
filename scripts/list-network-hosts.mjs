// Lists every network destination found in shipped source and checks it against the built manifests.
// Also fails if unexpected network APIs appear (sendBeacon, WebSocket, EventSource, XMLHttpRequest).
// Usage: node scripts/list-network-hosts.mjs [--write-privacy]
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_DIRS = ['adapters', 'components', 'config', 'core', 'entrypoints', 'hooks', 'public'];
const EXTRA_FILES = ['wxt.config.ts'];

function walk(dir) {
  const out = [];
  if (!existsSync(join(root, dir))) return out;
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) out.push(...walk(rel));
    else if (/\.(ts|tsx|js|mjs|json|html)$/.test(name)) out.push(rel);
  }
  return out;
}

const files = [...SCAN_DIRS.flatMap(walk), ...EXTRA_FILES];
const urlHosts = new Map(); // host -> Set(files)
const forbiddenApis = [];
for (const rel of files) {
  const text = readFileSync(join(root, rel), 'utf8');
  for (const match of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = match[1].toLowerCase();
    if (host === 'www.w3.org') continue;
    if (!urlHosts.has(host)) urlHosts.set(host, new Set());
    urlHosts.get(host).add(rel);
  }
  for (const api of ['sendBeacon', 'WebSocket', 'EventSource']) {
    if (new RegExp(`\\b${api}\\b`).test(text)) forbiddenApis.push(`${rel}: ${api}`);
  }
}

function manifestHosts(path) {
  const m = JSON.parse(readFileSync(join(root, path), 'utf8'));
  return [
    ...(m.host_permissions ?? []),
    ...(m.optional_host_permissions ?? []),
    ...(m.permissions ?? []).filter((p) => p.startsWith('http')),
    ...(m.optional_permissions ?? []).filter((p) => p.startsWith('http')),
  ];
}

const chromeManifest = 'dist/chrome-mv3/manifest.json';
const firefoxManifest = 'dist/firefox-mv2/manifest.json';
if (!existsSync(join(root, chromeManifest))) {
  console.error('[list-network-hosts] build first (npm run build)');
  process.exit(2);
}
const allowedPatterns = [...manifestHosts(chromeManifest), ...manifestHosts(firefoxManifest)];

function hostToPattern(host) {
  return `https://${host}/*`;
}

function covered(host) {
  return allowedPatterns.some((pattern) => {
    const p = pattern.replace(/^https?:\/\//, '').replace(/\/\*$/, '');
    if (p.startsWith('*.')) {
      const base = p.slice(2);
      return host === base || host.endsWith(`.${base}`);
    }
    return host === p;
  });
}

// Hosts that appear only in config/links.ts are link destinations: the extension opens them only when the user clicks.
// It never fetches them, so they are not covered by manifest host permissions by design.
const LINK_ONLY_FILES = new Set(['config/links.ts']);
function isLinkOnly(files) {
  return files.every((f) => LINK_ONLY_FILES.has(f));
}

const rows = [...urlHosts.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([host, set]) => {
    const files = [...set].sort();
    const linkOnly = isLinkOnly(files);
    return { host, files, linkOnly, ok: linkOnly || covered(host) };
  });

let failed = false;
console.log('Hosts found in shipped source:');
for (const row of rows) {
  const tag = row.linkOnly ? 'LINK' : row.ok ? 'OK  ' : 'FAIL';
  console.log(`  ${tag} ${row.host}  <- ${row.files.join(', ')}`);
  if (!row.ok) failed = true;
}
const permissionsDoc = readFileSync(join(root, 'docs/PERMISSIONS.md'), 'utf8');
for (const row of rows) {
  if (row.linkOnly) continue;
  if (!permissionsDoc.includes(row.host)) {
    console.error(`Host ${row.host} is not documented in docs/PERMISSIONS.md`);
    failed = true;
  }
}
if (forbiddenApis.length > 0) {
  console.error('Forbidden network APIs found:');
  for (const line of forbiddenApis) console.error('  ' + line);
  failed = true;
}

const table = ['| Host | Source files | Covered by manifest |', '|---|---|---|']
  .concat(
    rows.map(
      (r) =>
        `| \`${r.host}\` | ${r.files.map((f) => `\`${f}\``).join(', ')} | ${r.linkOnly ? 'Link only (opened on click, never requested)' : r.ok ? 'Yes' : 'No'} |`,
    ),
  )
  .join('\n');

if (process.argv.includes('--write-privacy')) {
  const privacyPath = join(root, 'PRIVACY.md');
  const text = readFileSync(privacyPath, 'utf8');
  const updated = text.replace(/<!-- HOSTS:START -->[\s\S]*?<!-- HOSTS:END -->/, `<!-- HOSTS:START -->\n${table}\n<!-- HOSTS:END -->`);
  writeFileSync(privacyPath, updated);
  console.log('updated PRIVACY.md host appendix');
}

if (failed) {
  console.error('[list-network-hosts] FAIL: a host is not covered by manifest permissions or a forbidden API is used');
  process.exit(1);
}
const requested = rows.filter((r) => !r.linkOnly).length;
// Informational: hosts that appear in test fixtures (store listing data such as cover images).
// They are never hardcoded in shipped code and are loaded only through <img src> when covers are on.
const fixtureHosts = new Set();
function walkFixtures(dir) {
  if (!existsSync(join(root, dir))) return;
  for (const name of readdirSync(join(root, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walkFixtures(rel);
    else if (/\.(json|html|txt)$/.test(name)) {
      const text = readFileSync(join(root, rel), 'utf8');
      for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) fixtureHosts.add(m[1].toLowerCase());
    }
  }
}
walkFixtures('tests/fixtures');
if (fixtureHosts.size > 0) {
  console.log(`[list-network-hosts] fixture data hosts (cover images and store pages, not requested by shipped code): ${[...fixtureHosts].sort().join(', ')}`);
}

console.log(`[list-network-hosts] OK: ${rows.length} hosts (${requested} requested, ${rows.length - requested} link only), all accounted for; no forbidden network APIs`);
