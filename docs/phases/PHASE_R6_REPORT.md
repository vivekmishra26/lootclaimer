# Phase R6 report: Release engineering

## What was built

- `scripts/release.mjs` (`npm run release`): refuses a dirty git tree; runs compile, tests and both builds; copies `LICENSE` into both built folders; removes older `lootclaimer-*.zip` and `SHA256SUMS.txt`; writes `-chrome.zip`, `-firefox.zip` and `-sources.zip` (from `git archive` of `HEAD`); writes `SHA256SUMS.txt`; prints sizes and hashes.
- `scripts/verify-release.mjs`: unpacks each package to a temp dir and asserts version, icons, LICENSE, no source maps, no test or fixture files, size under 2 MB, sources content and checksums.
- `scripts/bump-version.mjs` (`npm run bump-version <patch|minor|major>`): refuses a dirty tree; updates `package.json`, `config/brand.ts` and inserts a CHANGELOG skeleton.
- `scripts/extract-release-notes.mjs`: prints the CHANGELOG section for a tag; 5 tests in `tests/unit/releaseNotes.test.ts`.
- `docs/BUILDING.md`: exact Node 24.22.1 and npm 11.19.1, clone, checkout tag, install, commands, outputs, Firefox package contents and reviewer notes.
- `.github/workflows/release.yml`: on tag `v*`, runs `npm run release`, extracts notes, attests provenance (`actions/attest-build-provenance`), creates the GitHub Release with the three zips and `SHA256SUMS.txt`.

## Gate output (real)

```text
$ npm run release            (clean tree, exit 0)
[release] packages:
  lootclaimer-1.1.0-chrome.zip  268.62 kB
  lootclaimer-1.1.0-firefox.zip  268.60 kB
  lootclaimer-1.1.0-sources.zip  811.85 kB
[release] wrote dist/SHA256SUMS.txt
[release] done: LootClaimer 1.1.0
$ node scripts/verify-release.mjs
lootclaimer-1.1.0-chrome.zip: 0.26 MB, 26 files, manifest 1.1.0, icons OK, LICENSE OK
lootclaimer-1.1.0-firefox.zip: 0.26 MB, 26 files, manifest 1.1.0, icons OK, LICENSE OK
lootclaimer-1.1.0-sources.zip: 273 files, LICENSE + README + BUILDING present
[verify-release] OK: LootClaimer 1.1.0 packages verified
$ (cd dist && sha256sum -c SHA256SUMS.txt)
lootclaimer-1.1.0-chrome.zip: OK
lootclaimer-1.1.0-firefox.zip: OK
lootclaimer-1.1.0-sources.zip: OK
$ npx vitest run tests/unit/releaseNotes.test.ts -> Tests 5 passed (5)
```

Workflow YAML files are parsed by `scripts/check-repo-health.mjs` (js-yaml), all valid. Local annotated tag `v1.1.0` created; not pushed.

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| `scripts/release.mjs` clean-tree check, gates, three zips, checksums, sizes, remove old zips | Yes | output above | - |
| `scripts/bump-version.mjs` updates package, brand constant, changelog; refuses dirty tree | Yes | `scripts/bump-version.mjs`; tested usage error and dirty-tree check | - |
| `workflows/release.yml` on tag `v*`, release notes from CHANGELOG, provenance, assets | Yes | workflow file; extractor tested | Provenance action included; its real run can only be checked on GitHub |
| Firefox sources zip has LICENSE, README, BUILDING instructions | Yes | `verify-release` output | - |
| Local annotated tag `v1.1.0` | Yes | `git tag` output in R8 | Not pushed |
| Gate: release, new zips, old 1.0.0 zips gone, sha256sum -c, unpack asserts, extractor test, YAML parse | Yes | output above | - |
