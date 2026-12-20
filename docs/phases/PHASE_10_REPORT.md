# Phase 10 report: Hardening, packaging, docs

## What was built

- README (install from zip for Chrome and Firefox, usage, permissions table, FAQ, captcha/Cloudflare troubleshooting, disclaimer, MIT license, dev scripts).
- `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`, `docs/STORE_LISTING.md`, updated `docs/DECISIONS.md`, `docs/MANUAL_QA.md`.
- Final packages in `dist/`:
  - `dist/lootclaimer-1.0.0-chrome.zip` (264.6 kB)
  - `dist/lootclaimer-1.0.0-firefox.zip` (264.6 kB)
  - `dist/lootclaimer-1.0.0-sources.zip` (506.7 kB)

## Clean-install verification (real output)

```text
$ rm -rf node_modules dist .wxt && npm ci
$ npm run compile            -> tsc --noEmit (exit 0)
$ npm test                   -> Test Files 18 passed (18) / Tests 214 passed (214)
$ npm run build              -> Built extension
$ npm run build:firefox      -> Finished
$ npm run zip                -> dist/lootclaimer-1.0.0-chrome.zip 264.6 kB
$ npm run zip:firefox        -> dist/lootclaimer-1.0.0-firefox.zip 264.58 kB
                                dist/lootclaimer-1.0.0-sources.zip 506.73 kB
$ node scripts/permission-diff.mjs dist/chrome-mv3/manifest.json dist/firefox-mv2/manifest.json release/permissions-snapshot.json
[permission-diff] OK: manifests match the reviewed permission snapshot.
$ npm run canary             -> Test Files 1 passed (1) / Tests 7 passed (7)
$ node scripts/assert-extensible.mjs HEAD -> OK: 10 files changed, all inside allowed paths
```

## Final Self-Diff: Section 1 core features

| Feature | Present | Evidence |
|---|---|---|
| Auto-claim schedule: browser start, hourly, 6h, 12h, daily with preferred hour | Yes | `core/scheduler.ts`, `entrypoints/background.ts` (`onStartup`, `onAlarm`), `tests/unit/scheduler.test.ts` |
| Claim now with live progress | Yes | `App.tsx` runNow, `runState` in popup, `status` aria-live; not clicked in a real browser here |
| Free Games tab: current + upcoming, filter by store, In library state | Yes | `core/gameView.ts`, `components/GamesList.tsx`, `tests/unit/popup.test.tsx` |
| Per-store on/off toggles, access requested on enable | Yes | `components/Settings.tsx`, `core/permissions.ts`, `tests/unit/permissions.test.ts` |
| Login-state indicator + Log in link | Yes | `Settings.tsx`, `core/loginState.ts`, background `reportLoginState` |
| List-only mode | Yes | `runner.ts`, `App.tsx`, `GameCard.tsx`, popup test |
| Skip rules (mature, Steam review threshold) | Yes | `core/skipRules.ts`, `adapters/steam/list.ts` review lookup, popup test |
| Optional notifications for new games | Yes | `core/notify.ts`, `tests/unit/notify.test.ts`, silent start |
| Health panel, last result, Try again, Copy problem report | Yes | `components/HealthDialog.tsx`, `core/problemReport.ts`, `tests/unit/problemReport.test.ts` |
| Pending-redemptions list with dismiss | Yes | `core/pendingRedemptions.ts`, `components/PendingRedemptions.tsx`, `tests/unit/prime.test.ts` |
| First-install 30-minute grace, cancelled by manual run | Yes | `core/scheduler.ts`, background `cancelFirstGrace`, scheduler tests |
| i18n scaffolding (`_locales/en`) | Yes | `public/_locales/en/messages.json`, `tests/unit/i18n.test.ts` |
| No credentials, no captcha solving, no telemetry | Yes | no credential code paths; `adapters/epic/claim.content.ts` notices; `core/problemReport.ts`; README/PRIVACY |
| Rate limiting: Epic sequential + 30-90 s, others 3 s apart | Yes | `core/claimQueue.ts`, `tests/unit/claimQueue.test.ts` |
| Minimum permissions, optional hosts, manifest guard | Yes | `core/manifest.ts`, `tests/unit/manifestGuard.test.ts`, permission-diff |

## Known limits at hand-off

- Signed-in claims could not be run in this VM: no store sessions and no Chromium system libraries. Every claim flow is built against live signed-out fixtures and synthetic page fixtures and is listed in `docs/MANUAL_QA.md`.
- Epic mobile/sales extras and the IndieGala wheel are settings-only (inert). Prime's regional-host permission uses a re-toggle instead of a dedicated button. These are recorded in `docs/DECISIONS.md`.
