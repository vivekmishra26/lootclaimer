// Asserts every built permission and host pattern is justified in the matching store listing,
// and that listing name and summary stay inside store character limits.
// Usage: node scripts/check-permission-justifications.mjs
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const problems = [];

const TARGETS = [
  { browser: 'chrome', manifest: 'dist/chrome-mv3/manifest.json', listing: 'store/chrome/listing.md', nameMax: 45, summaryMax: 132, descMax: 16000 },
  { browser: 'firefox', manifest: 'dist/firefox-mv2/manifest.json', listing: 'store/firefox/listing.md', nameMax: 50, summaryMax: 132, descMax: 16000 },
  { browser: 'edge', manifest: 'dist/chrome-mv3/manifest.json', listing: 'store/edge/listing.md', nameMax: 45, summaryMax: 132, descMax: 16000 },
];

for (const target of TARGETS) {
  if (!existsSync(resolve(root, target.manifest))) {
    problems.push(`missing built manifest ${target.manifest}; run npm run build and build:firefox first`);
    continue;
  }
  const m = JSON.parse(readFileSync(resolve(root, target.manifest), 'utf8'));
  const listing = readFileSync(resolve(root, target.listing), 'utf8');

  const apiPerms = new Set([
    ...(m.permissions ?? []).filter((p) => !p.startsWith('http')),
    ...(m.optional_permissions ?? []).filter((p) => !p.startsWith('http')),
  ]);
  const hostPatterns = new Set([
    ...(m.host_permissions ?? []),
    ...(m.optional_host_permissions ?? []),
    ...(m.permissions ?? []).filter((p) => p.startsWith('http')),
    ...(m.optional_permissions ?? []).filter((p) => p.startsWith('http')),
  ]);

  for (const perm of apiPerms) {
    if (!listing.includes(`\`${perm}\``)) problems.push(`${target.listing}: permission ${perm} is not justified`);
  }
  for (const host of hostPatterns) {
    if (!listing.includes(`\`${host}\``)) problems.push(`${target.listing}: host ${host} is not justified`);
  }

  const name = listing.match(/^Name: (.+)$/m)?.[1]?.trim() ?? '';
  const summary = listing.match(/^Summary: (.+)$/m)?.[1]?.trim() ?? '';
  if (!name) problems.push(`${target.listing}: missing Name line`);
  if (!summary) problems.push(`${target.listing}: missing Summary line`);
  if (name.length > target.nameMax) problems.push(`${target.listing}: name is ${name.length} chars (max ${target.nameMax})`);
  if (summary.length > target.summaryMax) problems.push(`${target.listing}: summary is ${summary.length} chars (max ${target.summaryMax})`);

  const descStart = listing.indexOf('## Detailed description') >= 0 ? listing.indexOf('## Detailed description') : listing.indexOf('## Description');
  if (descStart >= 0) {
    const rest = listing.slice(descStart);
    const nextHeading = rest.slice(1).search(/\n## /);
    const section = (nextHeading >= 0 ? rest.slice(0, nextHeading + 1) : rest).trim();
    const descText = section.replace(/^## [^\n]+\n+/, '').trim();
    if (descText.length > target.descMax) problems.push(`${target.listing}: description is ${descText.length} chars (max ${target.descMax})`);
    if (descText.length < 100) problems.push(`${target.listing}: description is too short (${descText.length} chars)`);
  } else {
    problems.push(`${target.listing}: missing description section`);
  }

  if (!/privacy policy URL:\s*<?https:\/\/github\.com\/vivekmishra26\/lootclaimer\/blob\/main\/PRIVACY\.md>?/i.test(listing)) {
    problems.push(`${target.listing}: privacy policy URL is missing or not the repository PRIVACY.md`);
  }
  console.log(`${target.listing}: ${apiPerms.size} permissions, ${hostPatterns.size} host patterns justified; name ${name.length}/${target.nameMax}, summary ${summary.length}/${target.summaryMax}`);
}

if (problems.length > 0) {
  console.error('[check-permission-justifications] FAIL:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('[check-permission-justifications] OK: every built permission and host is justified in the store listings');
