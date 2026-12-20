// Static checks for the popup stylesheet. No browser is needed.
// Usage: node scripts/check-css.mjs
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(root, 'entrypoints/popup/style.css'), 'utf8');
const problems = [];

// 1. Light and dark token sets.
const rootBlock = css.match(/:root\s*\{([\s\S]*?)\}/);
if (!rootBlock) problems.push('missing :root token block');
const darkBlock = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?)\n\}/);
if (!darkBlock) problems.push('missing @media (prefers-color-scheme: dark) token block');
const TOKENS = ['--bg', '--surface', '--text', '--accent', '--border', '--muted', '--focus'];
if (rootBlock) {
  for (const token of TOKENS) {
    if (!new RegExp(`${token}\\s*:`).test(rootBlock[1])) problems.push(`light token set is missing ${token}`);
  }
}
if (darkBlock) {
  for (const token of TOKENS) {
    if (!new RegExp(`${token}\\s*:`).test(darkBlock[1])) problems.push(`dark token set is missing ${token}`);
  }
}

// 2. Visible keyboard focus style.
if (!/:focus-visible\s*\{[^}]*outline\s*:\s*[^;]*solid/.test(css)) {
  problems.push('missing a visible :focus-visible outline style');
}

// 3. 360 px popup width rule and narrow-screen fallback.
if (!/width\s*:\s*360px/.test(css) && !/min-width\s*:\s*360px/.test(css)) {
  problems.push('missing a 360px width or min-width rule for the popup body');
}
if (!/@media\s*\(max-width:\s*420px\)/.test(css)) {
  problems.push('missing a narrow-width media query for small windows');
}

// 4. No external fonts or images.
if (/@import\b/.test(css)) problems.push('stylesheet uses @import');
if (/url\(\s*['"]?(https?:)?\/\//i.test(css)) problems.push('stylesheet loads a remote url()');

if (problems.length > 0) {
  console.error(`[check-css] FAIL: ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`[check-css] OK: light and dark tokens (${TOKENS.length}), :focus-visible outline, 360px width rule, no @import or remote url()`);
