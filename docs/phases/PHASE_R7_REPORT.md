# Phase R7 report: Store submission kit

## What was built

- `store/chrome/listing.md`: name, summary, detailed description, category, single-purpose statement, remote-code declaration ("No"), data-usage statement, privacy URL, justification for all 6 API permissions and 16 host patterns (2 install-time + 14 optional), review notes.
- `store/firefox/listing.md`: same facts adapted to MV2 permission lists; `store/firefox/reviewer-notes.md`: build from sources, content-script table (which are manifest vs runtime-registered), runtime registration and optional permissions, test accounts ("not provided") with signed-out behavior and which flows need a login, safety checks reviewers can confirm.
- `store/edge/listing.md`: Chrome text with Edge fields and asset notes.
- `store/assets/CHECKLIST.md`: required sizes per store, what exists (128 icon, banner, social preview) and what the maintainer must produce, with the exact `npm run screenshots` command.
- `store/SUBMISSION_STEPS.md`: ordered steps for each store, account and 2-step verification notes, fee wording ("check the live console"), trader/non-trader declaration, review times ("typically days, but varies"), post-publish steps for `site/stores.json`.
- `scripts/check-permission-justifications.mjs`: parses both built manifests and asserts every permission and host pattern is named in the matching listing; checks name, summary and description limits and the privacy URL.

## Gate output (real)

```text
$ node scripts/check-permission-justifications.mjs
store/chrome/listing.md: 6 permissions, 16 host patterns justified; name 30/45, summary 113/132
store/firefox/listing.md: 6 permissions, 16 host patterns justified; name 30/50, summary 113/132
store/edge/listing.md: 6 permissions, 16 host patterns justified; name 30/45, summary 113/132
[check-permission-justifications] OK: every built permission and host is justified in the store listings
$ node scripts/check-repo-health.mjs
[check-repo-health] OK: 45 required files, 41 markdown files, 15 YAML files, 31 URLs checked
$ npx markdownlint-cli2 "**/*.md" "#node_modules" -> 0 issues
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| `store/chrome/listing.md` with name, summary <= 132, description, category, single purpose, every permission/host justification, remote code, data usage, privacy URL | Yes | file; checker output | - |
| `store/firefox/listing.md` + `reviewer-notes.md` (sources build, content scripts, runtime registration, optional permissions, no test accounts + signed-out behavior) | Yes | files | - |
| `store/edge/listing.md` | Yes | file | - |
| `store/assets/CHECKLIST.md` with sizes, existing vs missing, `npm run screenshots` | Yes | file | - |
| `store/SUBMISSION_STEPS.md` per store with fees, 2FA, trader declaration, review time wording | Yes | file | - |
| `scripts/check-permission-justifications.mjs` parses built manifests and checks every permission/host; character limits | Yes | output above | - |
| Texts accurate against the code | Yes | permission list copied from built manifests; no account or test-account claims; no fake links | - |
