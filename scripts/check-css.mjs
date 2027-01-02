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
const darkBlock = css.match(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\n\s*\}/);
if (!darkBlock) problems.push('missing @media (prefers-color-scheme: dark) token block');
const TOKENS = ['--bg', '--surface', '--surface-2', '--text', '--muted', '--primary', '--primary-2', '--accent', '--gold', '--success', '--warning', '--danger', '--border', '--focus'];
for (const [name, block] of [['light', rootBlock], ['dark', darkBlock]]) {
  if (!block) continue;
  for (const token of TOKENS) {
    if (!new RegExp(`${token}\\s*:`).test(block[1])) problems.push(`${name} token set is missing ${token}`);
  }
}
if (!/:root\[data-theme='dark'\]\s*\{/.test(css) || !/:root\[data-theme='light'\]\s*\{/.test(css)) {
  problems.push('missing explicit data-theme light/dark token blocks');
}

// 2. Visible keyboard focus style.
if (!/:focus-visible\s*\{[^}]*outline\s*:\s*[^;]*solid/.test(css)) {
  problems.push('missing a visible :focus-visible outline style');
}

// 3. Fixed 400 px popup width (no 100vw on the base rule: Chromium sizes the
//    real popup from it and 100vw collapses the window), narrow-screen
//    fallback, whole-popup scroll (body scrolls, panel does not).
const htmlBase = css.match(/\nhtml\s*\{([^}]*)\}/);
const bodyBase = css.match(/\nbody\s*\{([^}]*)\}/);
for (const [name, block] of [['html', htmlBase], ['body', bodyBase]]) {
  if (!block || !/width\s*:\s*400px/.test(block[1])) {
    problems.push(`popup ${name} needs a fixed width: 400px rule`);
  } else if (/100vw/.test(block[1])) {
    problems.push(`base ${name} width must not use 100vw (it collapses the real browser popup)`);
  }
}
if (!/@media\s*\(min-width:\s*100px\)\s*and\s*\(max-width:\s*340px\)/.test(css)) {
  problems.push('missing a guarded narrow-width media query for small windows');
}
if (!/\nbody\s*\{[^}]*overflow-y\s*:\s*auto/.test(css)) {
  problems.push('body must scroll as a whole (overflow-y: auto)');
}
if (!/\nhtml\s*\{[^}]*overflow\s*:\s*hidden/.test(css)) {
  problems.push('html must be overflow: hidden so only the body scrolls');
}
if (!/\.panel\s*\{[^}]*overflow\s*:\s*visible/.test(css)) {
  problems.push('the panel must not scroll on its own (overflow: visible)');
}
if (!/\.top-dock\s*\{[^}]*position\s*:\s*sticky[^}]*backdrop-filter\s*:/s.test(css)) {
  problems.push('the top dock must stay fixed (position: sticky) with frosted glass (backdrop-filter)');
}

// 4. Motion respects prefers-reduced-motion.
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css)) {
  problems.push('missing prefers-reduced-motion rule');
}

// 5. No external fonts or images.
if (/@import\b/.test(css)) problems.push('stylesheet uses @import');
if (/url\(\s*['"]?(https?:)?\/\//i.test(css)) problems.push('stylesheet loads a remote url()');

if (problems.length > 0) {
  console.error(`[check-css] FAIL: ${problems.length} problem(s)`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`[check-css] OK: light/dark/explicit theme tokens (${TOKENS.length}), :focus-visible, 400px width rule, whole-popup scroll, sticky glass top dock, reduced motion, no @import or remote url()`);
