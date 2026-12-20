# Phase R3 report: Extension changes (links, about, support prompt, version)

## What was built

- `config/links.ts`: author, repo, issues, new issue, releases, BMC and privacy/changelog URLs; `SUPPORT` flag; `buildIssueUrl`, `REPORT_PROBLEM_URL`, `buildProblemIssueUrl` (limit 6000 chars, falls back to a "paste the copied report" body).
- `scripts/lib/project-facts.mjs`: tooling mirror of the facts.
- Popup footer on every tab (`components/Footer.tsx`): Support on Buy Me a Coffee (heart icon), GitHub, Report a problem, Star on GitHub, version. All links `target="_blank" rel="noopener noreferrer"`, accessible names. Donation link hidden when `SUPPORT.enabled === false`.
- Settings "About" section: name, manifest version, MIT license, links (source, issues, releases, privacy policy, changelog) and disclaimer.
- Optional support card (`components/SupportPrompt.tsx`, rule in `core/supportPrompt.ts`): shown only when `SUPPORT.enabled`, `totalClaimed >= 5`, not dismissed, not snoozed and not shown in the last 30 days. Buttons: Buy me a coffee, Maybe later (snooze 30 days), Don't show again (permanent). State in `supportPrompt`; schema bumped to 2 with migration; strings in `_locales/en/messages.json`.
- Health dialog: new "Report a problem" link (`buildProblemIssueUrl`) next to "Copy problem report".
- Manifest: `homepage_url` = repo URL. No permission changes. Version bumped to `1.1.0` (`package.json`, `config/brand.ts`); `CHANGELOG.md` added.
- `scripts/diff-manifest.mjs` and baseline `release/manifest-baseline-1.0.0.json`.

## Gate output (real)

```text
$ npm run compile -> exit 0
$ npm test        -> Test Files 22 passed (22) / Tests 249 passed (249)
$ npm run build / build:firefox -> pass (version 1.1.0, homepage_url set, icons 16/32/48/96/128)
$ node scripts/diff-manifest.mjs
[chrome] 1.0.0 -> 1.1.0
  ALLOWED homepage_url: (absent) -> "https://github.com/vivekmishra26/lootclaimer"
  ALLOWED version: "1.0.0" -> "1.1.0"
[firefox] 1.0.0 -> 1.1.0  (same two allowed changes)
[diff-manifest] OK: only version, homepage_url and icons differ from 1.0.0
$ node scripts/permission-diff.mjs dist/chrome-mv3/manifest.json dist/firefox-mv2/manifest.json release/permissions-snapshot.json
[permission-diff] OK: manifests match the reviewed permission snapshot.
$ grep -rn "buymeacoffee.com/vivek.mishra" adapters components config core entrypoints hooks wxt.config.ts
(none)
$ grep -rln "github.com/" adapters components config core entrypoints hooks wxt.config.ts
config/links.ts
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| `links.ts` constants + `SUPPORT` + `buildIssueUrl` + `buildProblemIssueUrl` (<= 6000, fallback) | Yes | `config/links.ts`, `tests/unit/links.test.ts` | Uses `config/links.ts` (prompt path mapped; DECISIONS) |
| Footer on all tabs: 4 links + version, plain anchors, rel, aria, hidden donations when disabled | Yes | `components/Footer.tsx`, `tests/unit/r3-ui.test.tsx` | - |
| Settings About: name, version from manifest, MIT, links, disclaimer | Yes | `components/Settings.tsx`, r3-ui test | - |
| Support card rule + state + snooze/permanent + migration + locale strings | Yes | `core/supportPrompt.ts`, `SupportPrompt.tsx`, `core/storage.ts` v2, `tests/unit/supportPrompt.test.ts`, storage tests, `_locales/en/messages.json` | - |
| Health dialog Report a problem uses problem-report template, copy still there | Yes | `components/HealthDialog.tsx`, r3-ui tests | - |
| Manifest `homepage_url`, no new permissions | Yes | `wxt.config.ts`, manifestGuard test, permission-diff | - |
| Version 1.1.0 + CHANGELOG | Yes | `package.json`, `config/brand.ts`, `CHANGELOG.md` | - |
| Tests: link scan, footer, SUPPORT false, prompt table, issue URL, migration, manifestGuard | Yes | 249 tests | - |
| `scripts/diff-manifest.mjs` prints and asserts allowed differences | Yes | output above | - |
| Gate: compile, test, builds, diff-manifest, grep | Yes | output above | - |
