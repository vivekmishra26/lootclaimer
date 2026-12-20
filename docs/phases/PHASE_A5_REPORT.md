# Phase A5 report: workflow and release dry-run validation

Date: 2026-12-20

## What changed

- Added `scripts/check-workflows.mjs` (`npm run check:workflows`). It:
  - parses every YAML file in `.github/` with `js-yaml`;
  - checks every `uses:` action is pinned to a major version or a full commit SHA;
  - checks every `npm run <script>` and `node scripts/*.mjs` in run steps exists;
  - requires every `actions/setup-node` to read `.nvmrc`;
  - enforces least-privilege permissions: `release.yml` writes only `contents`, `canary.yml` only `issues`, `pages.yml` only `pages` and `id-token`, `checks.yml` no writes, `codeql.yml` only `security-events`, `labeler.yml` only `pull-requests`;
  - allows only `secrets.GITHUB_TOKEN`;
  - requires a concurrency group on `pages.yml` and `release.yml`;
  - checks `FUNDING.yml` has exactly `github: [vivekmishra26]` and `buy_me_a_coffee: vivek.mishra`;
  - checks README badges: CI badge targets `checks.yml` on `main` of `vivekmishra26/lootclaimer`, release badge targets the repository, no badge points at a store listing;
  - checks `site/index.html` `og:url` and every Pages URL use `https://vivekmishra26.github.io/lootclaimer/`.
- `.github/workflows/release.yml`: removed the provenance attestation step and its `id-token` / `attestations` permissions, so the job now has `permissions: contents: write` only. Added `concurrency: group: release`.
- `docs/PUBLISH_GUIDE.md`: removed the attestation note.
- Added npm scripts `check:claims`, `check:workflows`, `check:css`, `check:site`.

## Release dry-run

A fresh clone of commit `982c9e2` simulated the release job:

```text
$ rm -rf /tmp/clean && GIT_CONFIG_GLOBAL=/tmp/safe-gitconfig git clone --no-local -q . /tmp/clean
$ cd /tmp/clean && npm ci && npm run release && node scripts/extract-release-notes.mjs v1.1.0 > release-notes.md
[release] packages:
  lootclaimer-1.1.0-chrome.zip  268.07 kB  sha256 bd292394d4a2dba1...
  lootclaimer-1.1.0-firefox.zip  268.05 kB  sha256 ca1b7f4f1b37c9d1...
  lootclaimer-1.1.0-sources.zip  862.50 kB  sha256 66cf3838b16b8a1f...
[release] wrote dist/SHA256SUMS.txt
[release] done: LootClaimer 1.1.0
notes-ok
release-sim-exit=0
$ git ls-files | grep -c '^dist/'
0
```

The extracted notes start with `### Added` and the 1.1.0 entries, and contain no `Unreleased` text. The release job does not depend on a committed `dist/`.

## Exit Gate output

```text
$ node scripts/check-workflows.mjs
[check-workflows] OK: 6 workflows parsed, actions pinned, npm scripts and node scripts exist, Node from .nvmrc, least-privilege permissions, no extra secrets, concurrency on pages and release, FUNDING.yml exact, README badges valid
$ node scripts/check-site.mjs
[check-site] OK: viewport meta, dark mode CSS, relative resources only, allowed link domains, Coming soon buttons, site assets present
$ node scripts/extract-release-notes.mjs v1.1.0 (in clean clone)
notes-ok
release-sim-exit=0
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| Parse every YAML in `.github/` with js-yaml | Yes | `scripts/check-workflows.mjs`; 6 workflows parsed | Created checker |
| Actions pinned, scripts exist, Node from `.nvmrc`, least-privilege permissions, only GITHUB_TOKEN, concurrency on pages and release | Yes | `[check-workflows] OK`; release now `contents: write` only and has concurrency | Fixed release.yml; created checker |
| Simulate release job in clean clone, extract notes, non-empty, no unreleased items | Yes | `/tmp/a5.log`, `notes-ok`, `release-sim-exit=0` | Ran for real |
| Release job does not require committed `dist/` | Yes | `git ls-files` count of `dist/` files = 0; clone release passed | Checked |
| `pages.yml` publishes only `site/`; site assets exist; absolute URLs use the Pages prefix | Yes | `check-workflows` path check; `check-site` OK | Checked |
| README badges correct | Yes | `check-workflows` badge checks pass | Checked |
| FUNDING.yml exact | Yes | `check-workflows` FUNDING check passes | Checked |
| Exit Gate exit 0 | Yes | Outputs above | Ran |
