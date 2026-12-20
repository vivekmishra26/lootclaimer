# Phase R8 report: Final verification and handoff

## 1. Clean verification chain (one continuous run, exit 0)

Command:

```text
rm -rf node_modules dist .output .wxt && npm ci && npm run compile && npm test && npm run build && npm run build:firefox && node scripts/diff-manifest.mjs && node scripts/check-repo-health.mjs && node scripts/check-permission-justifications.mjs && npm run canary && node scripts/assert-extensible.mjs && npm run release && node scripts/verify-release.mjs
```

Real output tails:

```text
npm ci                      -> exit 0
npm run compile             -> exit 0
npm test                    -> Test Files 23 passed (23) / Tests 254 passed (254)
npm run build               -> Built extension
npm run build:firefox       -> Finished
diff-manifest               -> [diff-manifest] OK: only version, homepage_url and icons differ from 1.0.0
check-repo-health           -> [check-repo-health] OK: 45 required files, 43 markdown files, 15 YAML files, 27 URLs checked
check-permission-justifications -> [check-permission-justifications] OK: every built permission and host is justified in the store listings
npm run canary              -> Test Files 1 passed (1) / Tests 7 passed (7)
assert-extensible           -> [assert-extensible] OK: Phase 9 commit b68cc6b changed 10 files, all inside allowed paths
                               [assert-extensible] OK: 6 adapters in adapters/ are registered in core/registry.ts (19 non-empty lines)
npm run release             -> lootclaimer-1.1.0-chrome.zip 268.62 kB
                               lootclaimer-1.1.0-firefox.zip 268.60 kB
                               lootclaimer-1.1.0-sources.zip 832.02 kB
                               [release] done: LootClaimer 1.1.0
verify-release              -> lootclaimer-1.1.0-chrome.zip: 0.26 MB, 26 files, manifest 1.1.0, icons OK, LICENSE OK
                               lootclaimer-1.1.0-firefox.zip: 0.26 MB, 26 files, manifest 1.1.0, icons OK, LICENSE OK
                               lootclaimer-1.1.0-sources.zip: 288 files, LICENSE + README + BUILDING present
                               [verify-release] OK: LootClaimer 1.1.0 packages verified
```

Additional checks after the chain:

```text
npx markdownlint-cli2 "**/*.md" "#node_modules" -> Summary: 0 issues in 0 files
npx html-validate site/index.html               -> exit 0
node scripts/list-network-hosts.mjs             -> [list-network-hosts] OK: 17 hosts (15 requested, 2 link only)
(cd dist && sha256sum -c SHA256SUMS.txt)        -> all three zips OK (verified in R6 and by verify-release)
```

One failure was found during the first R8 run and fixed: `check-permission-justifications.mjs` expected a bare privacy URL, but markdownlint had turned the Edge listing URL into `<...>` autolink form. The regex now accepts an optional `<` and `>`. The fix is committed, and the chain above ran clean after it.

## 2. Leftover scan

- Scan for the placeholder tokens (the `YOUR_` prefix, the TO-DO and FIX-ME marker words, the filler-text phrase and the example dot com test domain):
  - none of the placeholder tokens appear outside the checker's own pattern list and the maintainer checklist file name token.
  - the example dot com domain appears only in unit tests (and one scrubbing test string), never in shipped code, docs, site or store files. `scripts/check-repo-health.mjs` scans all shipped and doc files and fails on it.
- `vivekmishra` without `26`: no matches. `vivekmishra26` appears only in `config/links.ts`, `scripts/lib/project-facts.mjs`, tooling scripts, `LICENSE`, `README.md`, docs, `.github/FUNDING.yml`, `.github/ISSUE_TEMPLATE/config.yml`, `site/index.html`, `store/*/listing.md`, `store/SUBMISSION_STEPS.md`, `CHANGELOG.md` and `tests/unit/links.test.ts`.
- Secret patterns: the only `ghp_` and `AKIA` hits are the regex patterns in `scripts/check-repo-health.mjs` and fake strings inside `tests/unit/problemReport.test.ts` that assert scrubbing. `password=` appears only inside the captured GOG HTML fixture. No real credential or token exists in the repository.

## 3. Handoff files

- `docs/PUBLISH_GUIDE.md`: `gh` commands for repo creation, push, topics, Pages, security settings, social preview, labels and release, plus manual steps when `gh` is missing.
- `docs/MAINTAINER_TODO.md`: prioritized checkbox list with the first three actions highlighted (finish BMC and test the link, signed-in QA, publish the repo).

## 4. Repository state

- Working tree clean.
- Local annotated tag `v1.1.0` on the final commit; not pushed.
- GitHub: the user `vivekmishra26` exists (public API returned 200). The repository `vivekmishra26/lootclaimer` does not exist yet (API returned 404). This environment has no `gh` CLI and no GitHub token, so the repository could not be created or pushed from here. `docs/PUBLISH_GUIDE.md` has the exact steps.

## 5. Self-Diff: Section 1 goals

| Goal | Done? | Evidence |
|---|---|---|
| 1. Professional open-source repository (README, docs, templates, CI, release automation, security policy) | Yes | README badge/outline, `.github/` templates and 6 workflows, `CONTRIBUTING`, `SECURITY`, `CODE_OF_CONDUCT`, `CHANGELOG`, release script and tag |
| 2. Small, safe extension changes (donation and GitHub links, About, optional support prompt, version 1.1.0) | Yes | `diff-manifest.mjs` shows only version, homepage_url, icons; 254 tests including footer, About, prompt rules, migration; `SUPPORT.enabled=false` hides donation UI (tested) |
| 3. Original brand assets (icons, banner, social preview) | Yes | `assets/brand/*`, `public/icon/*`; PNG sizes asserted by `brand.test.ts`; images viewed during the build |
| 4. Store-submission kit | Yes | `store/` listings, reviewer notes, checklist, submission steps; `check-permission-justifications.mjs` passes |
| 5. Rebuilt zips with new version and publish steps | Yes | `dist/lootclaimer-1.1.0-{chrome,firefox,sources}.zip`, `SHA256SUMS.txt`; old 1.0.0 zips removed by `release.mjs`; `docs/PUBLISH_GUIDE.md` |
| Hard constraint: no new permissions | Yes | `diff-manifest.mjs`, `permission-diff.mjs`, extended `manifestGuard.test.ts` |
| Hard constraint: no network calls except stores | Yes | `list-network-hosts.mjs`: 15 requested store hosts + 2 link-only hosts (GitHub, Buy Me a Coffee), no forbidden APIs |
| Hard constraint: no tracking | Yes | No analytics or telemetry code; `PRIVACY.md`; host list |

## 6. Self-Diff: phase gates R1 to R8

| Phase | Gate | Done? | Evidence |
|---|---|---|---|
| R1 | Baseline gates pass, reports exist, `STATUS.md` honest | Yes | 214 baseline tests, `PHASE_R1_REPORT.md`; browser render skipped because no Chromium libraries; `npm run screenshots` created for the maintainer |
| R2 | Icons and brand scripts clean and idempotent, dimensions tested, manifests show icons, no store art | Yes | `brand.test.ts`; manifest icons in both builds; sha256 idempotency checks |
| R3 | Compile, tests, builds, `diff-manifest.mjs`, grep for BMC URL only in `links.ts` | Yes | 249 tests at R3; output in `PHASE_R3_REPORT.md` |
| R4 | `check-repo-health.mjs` exit 0; markdownlint zero errors | Yes | output in `PHASE_R4_REPORT.md` |
| R5 | Health check, `html-validate`, `list-network-hosts`, README render with Mermaid and images | Yes | output in `PHASE_R5_REPORT.md`; landing page and README not viewed in a browser (no browser here) |
| R6 | `npm run release` clean, 1.1.0 zips, old zips removed, `sha256sum -c`, unpack asserts, notes test, YAML parse, tag | Yes | output in `PHASE_R6_REPORT.md`; tag `v1.1.0` local |
| R7 | `check-permission-justifications.mjs` exit 0 | Yes | output in `PHASE_R7_REPORT.md` |
| R8 | Full chain exit 0, leftover scan clean, guides written, tree clean, tag present | Yes | this report |

## 7. What could not be verified in this environment

- Signed-in claiming on any store (no store sessions in the VM); listed in `docs/MANUAL_QA.md`.
- Popup and landing page rendering in a real browser (no Chromium or system libraries here); `npm run screenshots` is ready for the maintainer.
- Live GitHub and Buy Me a Coffee pages from the popup links; the repository does not exist yet and the BMC page is not finished.
- GitHub Actions runs (`checks`, `canary`, `release`, `codeql`, `pages`) and Pages deployment; these run only after the first push.
- Creating and pushing the GitHub repository (no `gh` CLI or GitHub token in this environment).
- Store submissions and review outcomes.
