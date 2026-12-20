// Prints the CHANGELOG.md section for a tag or version.
// Usage: node scripts/extract-release-notes.mjs v1.1.0   (or 1.1.0)
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Pure extractor: returns the markdown body for one version, or throws when the section is missing. */
export function extractNotes(changelog, version) {
  const wanted = version.replace(/^v/, '');
  const lines = changelog.split('\n');
  const startRe = new RegExp(`^## \\[${wanted.replace(/\./g, '\\.')}\\]`);
  const start = lines.findIndex((line) => startRe.test(line));
  if (start === -1) throw new Error(`No CHANGELOG section for version ${wanted}`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## \[/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join('\n').trim();
  if (!body) throw new Error(`CHANGELOG section for ${wanted} is empty`);
  return body;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tag = process.argv[2];
  if (!tag) {
    console.error('Usage: node scripts/extract-release-notes.mjs <tag-or-version>');
    process.exit(2);
  }
  const changelog = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'CHANGELOG.md'), 'utf8');
  try {
    process.stdout.write(extractNotes(changelog, tag) + '\n');
  } catch (err) {
    console.error(`[extract-release-notes] ${err.message}`);
    process.exit(1);
  }
}
