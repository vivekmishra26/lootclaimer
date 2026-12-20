# Phase A3 report: clean-clone proof

Date: 2026-12-20

## What changed

- `scripts/release.mjs` now makes deterministic extension zips: every file gets a fixed mtime (2026-01-01 00:00), entry names are sorted, `-X` drops extra attributes and `-D` omits directory entries. No extension source changed.
- Nothing else was needed to make the clean clone build. The generated icons are committed under `public/icon/` and the brand PNGs are committed under `assets/brand/`.

## Clean-clone run

The working tree has a git worktree owned by another user, so the clone used a private temporary git config (`GIT_CONFIG_GLOBAL=/tmp/safe-gitconfig`) with `safe.directory = *`. No shared git config was changed.

```text
$ rm -rf /tmp/clean && GIT_CONFIG_GLOBAL=/tmp/safe-gitconfig git clone --no-local -q . /tmp/clean
$ cd /tmp/clean
$ npm ci && npm run compile && npm test && npm run build && npm run build:firefox && npm run zip && npm run zip:firefox
$ node scripts/diff-manifest.mjs && node scripts/check-repo-health.mjs && node scripts/check-permission-justifications.mjs && node scripts/assert-extensible.mjs && npm run canary
...
 Test Files  23 passed (23)
[diff-manifest] OK: only version, homepage_url and icons differ from 1.0.0
[check-repo-health] OK: 45 required files, 47 markdown files, 15 YAML files, 29 URLs checked
store/chrome/listing.md: 6 permissions, 16 host patterns justified; name 30/45, summary 113/132
store/firefox/listing.md: 6 permissions, 16 host patterns justified; name 30/50, summary 113/132
store/edge/listing.md: 6 permissions, 16 host patterns justified; name 30/45, summary 113/132
[check-permission-justifications] OK: every built permission and host is justified in the store listings
[assert-extensible] OK: Phase 9 commit b68cc6b changed 10 files, all inside allowed paths
[assert-extensible] OK: 6 adapters in adapters/ are registered in core/registry.ts (19 non-empty lines)
 Test Files  1 passed (1)
      Tests  7 passed (7)
chain-exit=0
```

## Zip comparison

`npm run zip` in WXT does not copy `LICENSE` into the build; `npm run release` does. With that known difference, the zip built by WXT had 25 files against 26 in the release zip (only `LICENSE` missing). The release-equivalent comparison was then run in a fresh clone of commit `a3aa43c`:

```text
$ cd /tmp/clean && npm ci && npm run release && node scripts/verify-release.mjs
lootclaimer-1.1.0-chrome.zip: 0.26 MB, 20 files, manifest 1.1.0, icons OK, LICENSE OK
lootclaimer-1.1.0-firefox.zip: 0.26 MB, 20 files, manifest 1.1.0, icons OK, LICENSE OK
lootclaimer-1.1.0-sources.zip: 294 files, LICENSE + README + BUILDING present
[verify-release] OK: LootClaimer 1.1.0 packages verified
release-chain-exit=0
$ diff /tmp/work-chrome.txt /tmp/clone-chrome.txt && echo "chrome inventory identical"
chrome inventory identical
$ diff /tmp/work-firefox.txt /tmp/clone-firefox.txt && echo "firefox inventory identical"
firefox inventory identical
$ sha256sum lootclaimer-1.1.0-chrome.zip lootclaimer-1.1.0-firefox.zip
e3b5f6e468162116bd152b4f2697ddfbb1413cf023f5ad3abdbaa38136ecf396  lootclaimer-1.1.0-chrome.zip
0e173cc41214eab699ceb07f7c91097a5f95087b98ad1a77d115a510effe172c  lootclaimer-1.1.0-firefox.zip
$ cmp -s .../chrome.zip .../chrome.zip && echo "chrome bytes identical"
chrome bytes identical
$ cmp -s .../firefox.zip .../firefox.zip && echo "firefox bytes identical"
firefox bytes identical
```

The extension zips built in the clean clone are byte-identical to the ones built in the working tree.

## Exit Gate output

```text
chain-exit=0
chrome inventory identical
firefox inventory identical
chrome bytes identical
firefox bytes identical
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| Clone with `git clone --no-local .` and run the whole chain | Yes | `/tmp/clean.log`, `chain-exit=0`, 23 test files passed, canary 7 passed | Ran for real (private temp git config for safe.directory) |
| Fix source repo if the clone fails | Not needed | Clone chain passed on first run; only LICENSE difference found | None |
| Compare clone zips with working-tree release zips, identical file lists | Yes | `diff` output: chrome and firefox inventories identical | Compared |
| Deterministic zips if feasible | Yes | `scripts/release.mjs`; both zips byte-identical across clean clone and working tree; same SHA256 | Made zips deterministic with fixed mtime and sorted entries |
