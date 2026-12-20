# Phase A6 report: rebuild, retag, final artifacts

Date: 2026-12-20

## What changed

- Bumped the version from 1.1.0 to **1.1.1** with `npm run bump-version patch`. Reason: the pass changed extension code (`entrypoints/popup/App.tsx` markup) and `package.json` metadata, so the prompt rule "if extension code or manifest changed, bump to 1.1.1" applies. No permission, optional host, content script or manifest key changed; `node scripts/diff-manifest.mjs` still reports only version, `homepage_url` and icons.
- Filled the `CHANGELOG.md` 1.1.1 section and added the `v1.1.1` compare and release links.
- Updated current-version references from 1.1.0 to 1.1.1 in `README.md`, `docs/BUILDING.md`, `docs/CLAIMS_AUDIT.md`, `docs/PUBLISH_GUIDE.md`, `store/SUBMISSION_STEPS.md`, `store/edge/listing.md`, `store/firefox/reviewer-notes.md`, `.github/ISSUE_TEMPLATE/problem-report.yml`, `scripts/lib/project-facts.mjs`, `scripts/screenshots.mjs`, `scripts/extract-release-notes.mjs` and the tests. The 1.1.0 changelog section, `docs/phases/PHASE_R*_REPORT.md` and the 1.0.0 baseline manifest keep their historical 1.1.0 text.
- `scripts/diff-manifest.mjs` now reads the expected version from `package.json` instead of a hardcoded string.
- `scripts/check-repo-health.mjs` allows the two root GitHub URLs used in `docs/PUBLISH_GUIDE.md` (`https://github.com/` and `https://github.com/new`); every other GitHub URL must still be under `vivekmishra26`.
- Rewrote `docs/PUBLISH_GUIDE.md` with the exact push sequence (empty repo, `main`, tag `v1.1.1`, remote URL), three authentication options, repository settings clicks, label sync, the rule to upload the GitHub Release zips to stores, and the "never move a pushed tag" rule.
- Deleted the local tag `v1.1.0` and created the annotated tag `v1.1.1` at HEAD. The tag was never pushed.

## Exit Gate output

```text
$ git tag -n
v1.1.1          LootClaimer 1.1.1
$ git rev-parse HEAD^{commit}   (tag target)
(matches the A6 code commit at the time of the release run)

$ npm run release
[release] packages:
  lootclaimer-1.1.1-chrome.zip  268.07 kB  sha256 5e2b4e9220b59d6b...
  lootclaimer-1.1.1-firefox.zip  268.05 kB  sha256 20ee62f292f5f18e...
  lootclaimer-1.1.1-sources.zip  865.55 kB  sha256 c58e3787c4542ea1...
[release] wrote dist/SHA256SUMS.txt
[release] done: LootClaimer 1.1.1

$ node scripts/verify-release.mjs
lootclaimer-1.1.1-chrome.zip: 0.26 MB, 20 files, manifest 1.1.1, icons OK, LICENSE OK
lootclaimer-1.1.1-firefox.zip: 0.26 MB, 20 files, manifest 1.1.1, icons OK, LICENSE OK
lootclaimer-1.1.1-sources.zip: 301 files, LICENSE + README + BUILDING present
[verify-release] OK: LootClaimer 1.1.1 packages verified

$ (cd dist && sha256sum -c SHA256SUMS.txt)
lootclaimer-1.1.1-chrome.zip: OK
lootclaimer-1.1.1-firefox.zip: OK
lootclaimer-1.1.1-sources.zip: OK

$ npm run compile && npm test && npm run build && npm run build:firefox && node scripts/diff-manifest.mjs && node scripts/check-permission-justifications.mjs
a6-exit=0
 Test Files  24 passed (24)
      Tests  263 passed (263)
[diff-manifest] OK: only version, homepage_url and icons differ from 1.0.0
[check-permission-justifications] OK: every built permission and host is justified in the store listings
```

After phase A7 adds the post-push tooling, the tag is moved once more to the final HEAD (still unpushed) and `npm run release` is run again from the clean tree, so the shipped artifacts match the final tag.

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| Bump to 1.1.1 only if extension code or manifest changed | Yes | `App.tsx` markup changed in A4; `package.json` version 1.1.1; `config/brand.ts` `PRODUCT_VERSION = '1.1.1'` | Bumped patch |
| Update CHANGELOG and baseline checks | Yes | `CHANGELOG.md` 1.1.1 section; `diff-manifest` dynamic version; 263 tests pass | Updated |
| Move tag to final HEAD; delete old tag | Yes | `git tag -n` shows `v1.1.1`; `v1.1.0` deleted | Retagged |
| `npm run release` from clean tree; refresh checksums; `verify-release` | Yes | Output above; `sha256sum -c` all OK | Ran |
| Exact manual publish sequence in `docs/PUBLISH_GUIDE.md` | Yes | Section 2 contains the exact commands; sections 1, 3, 4, 7 cover repo creation, settings, labels and store-upload rule | Rewrote |
| Exit Gate exit 0 | Yes | Outputs above | Ran |
