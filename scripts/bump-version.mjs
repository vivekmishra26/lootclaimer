// Bumps the version in package.json, config/brand.ts and CHANGELOG.md.
// Usage: node scripts/bump-version.mjs <patch|minor|major>
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const kind = process.argv[2];
if (!['patch', 'minor', 'major'].includes(kind)) {
  console.error('Usage: node scripts/bump-version.mjs <patch|minor|major>');
  process.exit(2);
}

const status = execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim();
if (status.length > 0) {
  console.error('[bump-version] working tree is not clean. Commit or stash first.\n' + status);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const current = pkg.version;
const [major, minor, patch] = current.split('.').map(Number);
const next =
  kind === 'major' ? `${major + 1}.0.0` : kind === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;

pkg.version = next;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');

const brandPath = 'config/brand.ts';
const brand = readFileSync(brandPath, 'utf8');
if (!/export const PRODUCT_VERSION = '\d+\.\d+\.\d+';/.test(brand)) {
  console.error('[bump-version] PRODUCT_VERSION not found in config/brand.ts');
  process.exit(1);
}
writeFileSync(brandPath, brand.replace(/export const PRODUCT_VERSION = '\d+\.\d+\.\d+';/, `export const PRODUCT_VERSION = '${next}';`));

const date = new Date().toISOString().slice(0, 10);
const changelogPath = 'CHANGELOG.md';
const changelog = readFileSync(changelogPath, 'utf8');
const heading = `## [${next}] - ${date}`;
if (changelog.includes(heading)) {
  console.error(`[bump-version] CHANGELOG already has ${heading}`);
  process.exit(1);
}
const skeleton = `${heading}\n\n### Added\n\n- \n\n### Changed\n\n- Version bumped to ${next}.\n\n### Fixed\n\n- \n\n`;
const anchor = '## [Unreleased]';
const index = changelog.indexOf(anchor);
const updated = index === -1
  ? changelog.replace(/^(# Changelog[\s\S]*?\n)(## \[)/m, `$1${skeleton}$2`)
  : changelog.replace(anchor, `${anchor}\n\n${skeleton.trimEnd()}\n`);
writeFileSync(changelogPath, updated);

console.log(`[bump-version] ${current} -> ${next}`);
console.log('[bump-version] updated package.json, config/brand.ts, CHANGELOG.md (fill in the skeleton, then commit and tag)');
