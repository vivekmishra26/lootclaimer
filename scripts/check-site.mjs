// Static checks for the landing page under site/. No browser is needed.
// Usage: node scripts/check-site.mjs
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const siteDir = resolve(root, 'site');
const html = readFileSync(resolve(siteDir, 'index.html'), 'utf8');
const css = readFileSync(resolve(siteDir, 'style.css'), 'utf8');
const stores = JSON.parse(readFileSync(resolve(siteDir, 'stores.json'), 'utf8'));
const problems = [];
const doc = parse(html);

const ALLOWED_LINK_HOSTS = new Set([
  'github.com',
  'buymeacoffee.com',
  'vivekmishra26.github.io',
]);
const ALLOWED_ABSOLUTE_PREFIXES = [
  'https://github.com/vivekmishra26',
  'https://buymeacoffee.com/vivek.mishra',
  'https://vivekmishra26.github.io/lootclaimer/',
];

// 1. Viewport meta.
const viewport = doc.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '';
if (!/width=device-width/.test(viewport)) problems.push('missing viewport meta with width=device-width');

// 2. Dark mode handled in the stylesheet.
if (!/@media\s*\(prefers-color-scheme:\s*dark\)/.test(css)) problems.push('site/style.css has no prefers-color-scheme dark block');

// 3. No external requests: resources must be relative; links relative or on the allowed list.
function isAllowedUrl(url) {
  if (!/^(https?:)?\/\//i.test(url)) return true;
  return ALLOWED_ABSOLUTE_PREFIXES.some((prefix) => url.startsWith(prefix));
}
for (const el of doc.querySelectorAll('img, script, link, iframe, source, video, audio')) {
  const url = el.getAttribute('src') ?? el.getAttribute('href');
  if (!url) continue;
  if (/^(https?:)?\/\//i.test(url)) problems.push(`external resource request: <${el.rawTagName}> ${url}`);
  else if (!url.startsWith('#')) {
    const rel = url.split('?')[0].split('#')[0];
    if (!existsSync(resolve(siteDir, rel))) problems.push(`missing local resource: ${url}`);
  }
}
for (const el of doc.querySelectorAll('a')) {
  const href = el.getAttribute('href');
  if (!href || href.startsWith('#')) continue;
  if (/^(https?:)?\/\//i.test(href)) {
    let host = '';
    try {
      host = new URL(href).hostname;
    } catch {
      problems.push(`malformed link: ${href}`);
      continue;
    }
    if (!ALLOWED_LINK_HOSTS.has(host) || !isAllowedUrl(href)) problems.push(`link outside the allowed domains: ${href}`);
  } else {
    const rel = href.split('?')[0].split('#')[0];
    if (!existsSync(resolve(siteDir, rel))) problems.push(`missing local link target: ${href}`);
  }
}
for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
  const url = m[1].trim();
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:')) problems.push(`external or inline CSS url(): ${url}`);
  else if (!existsSync(resolve(siteDir, url.split('#')[0].split('?')[0]))) problems.push(`missing CSS asset: ${url}`);
}
for (const el of doc.querySelectorAll('meta[property="og:url"], meta[property="og:image"], meta[name="twitter:image"], meta[property="og:image:url"]')) {
  const content = el.getAttribute('content') ?? '';
  if (content && !isAllowedUrl(content)) problems.push(`meta URL outside the allowed prefix: ${content}`);
}

// 4. Store buttons are disabled with "Coming soon" until stores.json has a URL.
for (const key of ['chrome', 'firefox', 'edge']) {
  const value = stores[key];
  if (value !== null && !(typeof value === 'string' && /^https:\/\//.test(value))) {
    problems.push(`stores.json ${key} must be null or an https URL, got ${JSON.stringify(value)}`);
  }
  const button = doc.querySelector(`a[data-store="${key}"]`);
  if (!button) {
    problems.push(`missing store button for ${key}`);
    continue;
  }
  if (value === null) {
    if (button.getAttribute('aria-disabled') !== 'true') problems.push(`store button ${key} is not disabled while stores.json is null`);
    if (!/coming soon/i.test(button.textContent)) problems.push(`store button ${key} does not say Coming soon while stores.json is null`);
    if (button.getAttribute('href') !== '#') problems.push(`store button ${key} has a real href while stores.json is null`);
  }
}

// 5. Every shipped asset referenced by the page exists; the landing page only ships style.css, stores.json and assets/.
for (const needed of ['assets/logo.svg', 'assets/icon-128.png', 'assets/social-preview.png']) {
  if (!existsSync(resolve(siteDir, needed))) problems.push(`missing site asset: ${needed}`);
}

if (problems.length > 0) {
  console.error(`[check-site] FAIL: ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('[check-site] OK: viewport meta, dark mode CSS, relative resources only, allowed link domains, Coming soon buttons, site assets present');
