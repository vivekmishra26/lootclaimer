# Phase A7 report: post-push verifier and final handoff

Date: 2026-12-20

## What changed

- Added `scripts/post-push-check.mjs` and `npm run post-push`. It uses only Node `fetch`, needs no token and no dependency, and prints `PASS`, `WARN` or `FAIL` for:
  - repository page, raw `README.md`, raw `LICENSE`, the `PRIVACY.md` URL used in store listings, and the releases page (all `FAIL` when missing);
  - latest release assets via `api.github.com/repos/vivekmishra26/lootclaimer/releases/latest`, which must list `lootclaimer-<version>-chrome.zip`, `lootclaimer-<version>-firefox.zip`, `lootclaimer-<version>-sources.zip` and `SHA256SUMS.txt`;
  - latest `checks.yml` workflow run, which must exist, be completed and have conclusion `success`;
  - GitHub Pages URL and Buy Me a Coffee URL (`WARN` only, not `FAIL`).
  Exit code is 0 only when there is no `FAIL`.
- Added `--self-test` to the script. It runs 10 mocked scenarios with no network: all PASS, repository 404, missing release asset, failed workflow, no workflow runs, Actions 403, Pages 404 as `WARN`, Buy Me a Coffee 404 as `WARN`, network errors (required `FAIL`, Pages `WARN`), and release 404 (tag not pushed).
- Added `docs/POST_PUSH_CHECKS.md` with how to read the output and the fix for each failure: repository missing, branch not `main`, tag not pushed, Actions disabled, workflow permissions, failed checks run, Pages not enabled, Buy Me a Coffee not live.
- Rewrote `docs/MAINTAINER_TODO.md` as one prioritized checklist. Top items: (1) visual check of the popup in Chrome and Firefox, (2) signed-in QA per store, (3) create the empty repository and push using `docs/PUBLISH_GUIDE.md`, (4) run `npm run post-push`, (5) finish the Buy Me a Coffee setup and test the link, (6) Pages, labels, social preview, (7) store submissions. The manual visual check steps stay in the same file.

## Final clean-clone run

A fresh clone of commit `316a0c4` ran the complete chain:

```text
$ rm -rf /tmp/clean && GIT_CONFIG_GLOBAL=/tmp/safe-gitconfig git clone --no-local -q . /tmp/clean
$ cd /tmp/clean && npm ci && npm run compile && npm test && npm run build && npm run build:firefox && npm run zip && npm run zip:firefox \
  && node scripts/diff-manifest.mjs && node scripts/check-repo-health.mjs && node scripts/check-claims.mjs && node scripts/check-workflows.mjs \
  && node scripts/check-css.mjs && node scripts/check-site.mjs && node scripts/check-permission-justifications.mjs && node scripts/assert-extensible.mjs \
  && node scripts/post-push-check.mjs --self-test && npm run canary && npm run release && node scripts/verify-release.mjs
 Test Files  24 passed (24)
      Tests  263 passed (263)
[diff-manifest] OK: only version, homepage_url and icons differ from 1.0.0
[check-claims] OK: 75 files scanned for verified/works claims; 1 adapter bullets checked against git history, 11 context bullets logged
[check-workflows] OK: 6 workflows parsed, actions pinned, npm scripts and node scripts exist, Node from .nvmrc, least-privilege permissions, no extra secrets, concurrency on pages and release, FUNDING.yml exact, README badges valid
[check-css] OK: light and dark tokens (7), :focus-visible outline, 360px width rule, no @import or remote url()
[check-site] OK: viewport meta, dark mode CSS, relative resources only, allowed link domains, Coming soon buttons, site assets present
[check-permission-justifications] OK: every built permission and host is justified in the store listings
[assert-extensible] OK: 6 adapters in adapters/ are registered in core/registry.ts (19 non-empty lines)
[post-push --self-test] OK: 10 scenarios passed
 Test Files  1 passed (1)
      Tests  7 passed (7)
lootclaimer-1.1.1-chrome.zip: 0.26 MB, 20 files, manifest 1.1.1, icons OK, LICENSE OK
lootclaimer-1.1.1-firefox.zip: 0.26 MB, 20 files, manifest 1.1.1, icons OK, LICENSE OK
lootclaimer-1.1.1-sources.zip: 304 files, LICENSE + README + BUILDING present
[verify-release] OK: LootClaimer 1.1.1 packages verified
chain-exit=0
```

After this report is committed, the unpushed tag `v1.1.1` is moved to the final HEAD and `npm run release` is run again from the clean tree, so `dist/SHA256SUMS.txt` matches the final commit. The final hashes are in the hand-off message.

## Exit Gate output

```text
$ node scripts/post-push-check.mjs --self-test
[post-push --self-test] OK: 10 scenarios passed (all PASS, repo 404, missing asset, failed workflow, no runs, Actions 403, Pages 404 WARN, BMC 404 WARN, network errors, release 404)
$ chain-exit=0
$ git status --short
(clean)
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| `scripts/post-push-check.mjs` with Node fetch only, no tokens or dependencies | Yes | `scripts/post-push-check.mjs` imports only `node:fs`, `node:path`, `node:url` and project facts | Created |
| Checks repository, raw README and LICENSE, PRIVACY URL, releases, three zips plus checksums, checks workflow success, Pages WARN, Buy Me a Coffee WARN | Yes | 9 checks in `runChecks`; self-test asserts each name and status | Created |
| Exit 0 only when no FAIL | Yes | `process.exit(out.hasFail ? 1 : 0)`; self-test cases 7 and 8 show WARN keeps exit 0 | Implemented |
| `--self-test` with mocked fetch | Yes | `[post-push --self-test] OK: 10 scenarios passed` | Implemented |
| `npm run post-push` | Yes | `package.json` scripts | Added |
| `docs/POST_PUSH_CHECKS.md` with fix per failure | Yes | Table lists every check and fix | Created |
| Prioritized `docs/MAINTAINER_TODO.md` with the 7 top items | Yes | Items 1 to 7 in "Priority 1" | Rewrote |
| Final clean clone chain exits 0 and working tree clean | Yes | `/tmp/a7-clean.log`, `chain-exit=0`; `git status --short` empty | Ran |
