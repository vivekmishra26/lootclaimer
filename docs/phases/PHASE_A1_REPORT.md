# Phase A1 report: truth audit

Date: 2026-12-20

## What changed

- Corrected the itch.io release attribution. `adapters/itch/` first appeared in commit `b68cc6b` (phase 9), before the 1.1.0 version bump in `64893d7`, and `release/manifest-baseline-1.0.0.json` already lists the itch.io hosts. `CHANGELOG.md` now lists the itch.io adapter under 1.0.0. Removed "new in v1.1.0" from `README.md`, "Added in v1.1.0" from `docs/STATUS.md` and "added in 1.1.0" from `docs/ADDING_A_STORE.md`. Updated `tests/unit/releaseNotes.test.ts`.
- Confirmed one canonical privacy policy: root `PRIVACY.md`. `docs/PRIVACY.md` is a short pointer.
- Added `scripts/check-claims.mjs`:
  - fails on a non-negated use of the verification word, ignoring code blocks and inline code;
  - fails when a line says a store "works" without a `docs/STATUS.md` status qualifier;
  - checks every CHANGELOG bullet that introduces a store adapter against the adapter folder's first commit and the 1.1.0 bump commit; logs context bullets it cannot prove.
- Reworded "works" claims in `store/chrome/listing.md`, `store/edge/listing.md`, `store/STORE_LISTING.md`, `store/firefox/reviewer-notes.md`, `README.md`, `site/index.html` and `docs/PERMISSIONS.md`.
- Reworded positive completion wording in `docs/MAINTAINER_TODO.md`, `store/assets/CHECKLIST.md`, `docs/DECISIONS.md`, `docs/phases/PHASE_7_REPORT.md`, `docs/phases/PHASE_9_REPORT.md` and `docs/phases/PHASE_R1_REPORT.md`.
- Added `author`, `repository`, `bugs`, `homepage`, `keywords` and `engines` (`>=24`, matching `.nvmrc`) to `package.json`. Kept `private: true`; it does not block `npm run zip` or `npm run release`.
- Wrote `docs/CLAIMS_AUDIT.md` with 24 checked claims and their evidence.

## Exit Gate output

```text
$ node scripts/check-claims.mjs
[check-claims] OK: 67 files scanned for verified/works claims; 1 adapter bullets checked against git history, 11 context bullets logged
$ node scripts/check-repo-health.mjs
[check-repo-health] OK: 45 required files, 44 markdown files, 15 YAML files, 29 URLs checked
$ npx markdownlint-cli2 "**/*.md" "#node_modules"
Linting: 44 files
Summary: 0 issues in 0 files
$ grep -rniE "added in (v)?1\.1|new in (v)?1\.1" README.md site store docs CHANGELOG.md
(no output, exit 1 = no matches)
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| Fix itch.io release attribution everywhere | Yes | `CHANGELOG.md` 1.0.0 section; check-claims checked 1 adapter bullet; grep exit 1 | Fixed text and release notes test |
| One canonical root `PRIVACY.md` | Yes | Root `PRIVACY.md`; `docs/PRIVACY.md` is a 5-line pointer; listing URL check passes | Checked, no change needed |
| Add `scripts/check-claims.mjs` | Yes | `scripts/check-claims.mjs`; exit 0 | Created |
| Changelog store bullets vetted against git history | Yes | check-claims output: 1 checked, 11 context bullets logged | Created check |
| Cross-check factual claims and write `docs/CLAIMS_AUDIT.md` | Yes | `docs/CLAIMS_AUDIT.md` (24 rows) | Created and fixed 21 and 22 |
| `package.json` metadata | Yes | `author`, `repository`, `bugs`, `homepage`, `keywords`, `engines` present | Added missing fields |
| Exit Gate commands exit 0 | Yes | Output above | Ran for real |
