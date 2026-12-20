# Claims audit

Every factual sentence in `README.md`, `PRIVACY.md`, `site/index.html`, `store/*/listing.md`, `store/STORE_LISTING.md` and `docs/PERMISSIONS.md` was checked against the source code, git history and the built manifests on 2026-12-20.

| # | Claim | File | Evidence | Status |
|---|---|---|---|---|
| 1 | Six supported stores: Epic Games Store, Steam, GOG, IndieGala, Prime Gaming, itch.io | `README.md`, `site/index.html`, `store/*/listing.md`, `store/STORE_LISTING.md` | `core/types.ts` `PLATFORM_IDS`; `core/registry.ts` `ADAPTERS` (6 adapters) | OK |
| 2 | itch.io adapter shipped in 1.0.0, not added in 1.1.0 | `CHANGELOG.md`, `README.md`, `docs/STATUS.md`, `docs/ADDING_A_STORE.md`, `tests/unit/releaseNotes.test.ts` | `adapters/itch/` first commit `b68cc6b` (phase 9, before the 1.1.0 bump commit `64893d7`); `release/manifest-baseline-1.0.0.json` already lists the itch.io hosts | Fixed |
| 3 | 1.1.0 and 1.1.1 add no permission, optional host or content script | `CHANGELOG.md`, `README.md`, `docs/PERMISSIONS.md` | `node scripts/diff-manifest.mjs` (exact match except version, `homepage_url`, icons); `release/manifest-baseline-1.0.0.json` | OK |
| 4 | API permissions: `storage`, `tabs`, `scripting`, `alarms`, `declarativeNetRequestWithHostAccess`; optional `notifications` | `README.md`, `PRIVACY.md`, `store/*/listing.md`, `docs/PERMISSIONS.md` | `dist/chrome-mv3/manifest.json`, `dist/firefox-mv2/manifest.json`; `tests/unit/manifestGuard.test.ts` | OK |
| 5 | Install-time hosts are exactly two: Steam store and the public Epic promotions API | `README.md`, `site/index.html`, `store/*/listing.md`, `docs/PERMISSIONS.md` | Built manifests `host_permissions` (Chrome) and `permissions` host entries (Firefox); `core/accessGroups.ts` `CORE_HOST_PERMISSIONS` | OK |
| 6 | Every other store host is optional and requested when its store is turned on | `README.md`, `site/index.html`, `store/*/listing.md`, `docs/PERMISSIONS.md` | 14 optional host patterns in the built manifests; `core/accessGroups.ts` `ACCESS_GROUP_ORIGINS` (8 groups); `core/permissions.ts` `setStoreEnabled` calls `requestOrigins` on the click | OK |
| 7 | Every store starts off | `README.md`, `site/index.html` | `core/storage.ts` `createDefaults`: `enabled: {}` | OK |
| 8 | Schedule options: every hour, every 6 hours, every 12 hours, once a day at a preferred hour | `README.md`, `site/index.html`, `store/*/listing.md` | `core/constants.ts` `FREQUENCIES = ['hourly', '6h', '12h', 'daily']`; `core/storage.ts` `claimHour` default 10 | OK |
| 9 | First automatic run waits 30 minutes; Claim now cancels the wait | `README.md`, `site/index.html`, `store/*/listing.md` | `core/constants.ts` `FIRST_CLAIM_GRACE = 30 * MINUTE`; `core/scheduler.ts` `isGraceOver`, `cancelFirstGrace` | OK |
| 10 | Support card: shown after 5 claimed games, at most once every 30 days; "Maybe later" snoozes 30 days; "Don't show again" hides it forever; `SUPPORT.enabled = false` hides all donation UI | `CHANGELOG.md`, `README.md`, `PRIVACY.md` | `core/supportPrompt.ts` `SUPPORT_PROMPT_MIN_CLAIMED = 5`, `SUPPORT_PROMPT_COOLDOWN_MS = 30 days`; `tests/unit/supportPrompt.test.ts`, `tests/unit/r3-ui.test.tsx` | OK |
| 11 | Footer has four links (GitHub, Report a problem, Star on GitHub, optional Buy Me a Coffee) with `rel="noopener noreferrer"` | `CHANGELOG.md`, `README.md` | `components/Footer.tsx`; `tests/unit/r3-ui.test.tsx` Footer cases | OK |
| 12 | Settings About section shows version, MIT license, project links and disclaimer | `CHANGELOG.md`, `README.md` | `components/Settings.tsx` `.about`; `tests/unit/r3-ui.test.tsx` About case | OK |
| 13 | Nothing is sent to the developer; no telemetry, analytics or remote code | `PRIVACY.md`, `README.md`, `site/index.html`, `store/*/listing.md` | `node scripts/list-network-hosts.mjs`: 15 store hosts requested, `github.com` and `buymeacoffee.com` link-only; no analytics or remote code in `entrypoints/`, `core/`, `adapters/` | OK |
| 14 | Privacy policy lives at one canonical URL, `blob/main/PRIVACY.md` | `PRIVACY.md`, `store/*/listing.md`, `docs/PRIVACY.md` | Root `PRIVACY.md` is the only policy; `docs/PRIVACY.md` is a short pointer; `scripts/check-permission-justifications.mjs` asserts the listing URL | OK |
| 15 | A captcha waits up to 10 minutes, then continues | `README.md`, `store/chrome/listing.md` | `core/constants.ts` `EPIC_USER_WAIT_CAP = 10 * MINUTE` | OK |
| 16 | Activity log keeps the last 300 entries | `README.md`, `site/index.html`, `store/*/listing.md` | `core/constants.ts` `ACTIVITY_LOG_MAX = 300` | OK |
| 17 | Epic claims run one at a time with a 30 to 90 second pause; other stores open tabs 3 seconds apart | `README.md`, `docs/ARCHITECTURE.md`, `docs/PERMISSIONS.md` | `core/constants.ts` `EPIC_PAUSE_MIN`, `EPIC_PAUSE_MAX`, `OTHER_TAB_SPACING` | OK |
| 18 | Build needs Node 24 and npm 10 or newer | `README.md`, `docs/BUILDING.md`, `store/firefox/reviewer-notes.md` | `.nvmrc` = `24`; `package.json` `engines.node` = `>=24`; `docs/BUILDING.md` records the tested npm version | OK |
| 19 | Store buttons stay disabled with "Coming soon" until listing URLs exist | `README.md`, `site/index.html` | `site/stores.json` has `null` for all three stores; the page script only enables a button for an `https://` value | OK |
| 20 | Version is 1.1.1; repository links point at `vivekmishra26/lootclaimer` | `README.md`, `package.json`, store listings, `PRIVACY.md` | `package.json` version 1.1.1, `config/brand.ts` `PRODUCT_VERSION`, both built manifests report 1.1.1; `config/links.ts` and `scripts/lib/project-facts.mjs` | OK |
| 21 | Store listings do not claim a store "works"; status is "fixture-tested, signed-in verification pending" | `store/chrome/listing.md`, `store/edge/listing.md`, `store/STORE_LISTING.md`, `store/firefox/reviewer-notes.md` | Reworded; `node scripts/check-claims.mjs` enforces it | Fixed |
| 22 | Tests and docs do not claim a signed-in or live result that was not run | `docs/STATUS.md`, `docs/MANUAL_QA.md`, `docs/DECISIONS.md`, `docs/phases/PHASE_7_REPORT.md`, `docs/phases/PHASE_9_REPORT.md`, `store/assets/CHECKLIST.md`, `docs/MAINTAINER_TODO.md` | Reworded positive completion statements to "tested"; `node scripts/check-claims.mjs` fails on a non-negated use of the verification word | Fixed |
| 23 | `package.json` has name, version, description, MIT license, author, repository, bugs, homepage, keywords and engines | `package.json` | Fields added: `author`, `repository`, `bugs`, `homepage`, `keywords`, `engines`; `private: true` does not block `npm run zip` or `npm run release` (tested in phase A3) | Fixed |
| 24 | Every host in the shipped code is covered by the manifest | `PRIVACY.md` appendix, `docs/PERMISSIONS.md` | `node scripts/list-network-hosts.mjs` output: all requested hosts covered | OK |

## Notes

- "Store works" claims and the verification word are now enforced by `scripts/check-claims.mjs`.
- The limited claim "signed-out listing is fixture-tested" is backed by `tests/fixtures/` captures dated 2026-12-20 and the signed-out canary.
- Any claim about signed-in claiming stays "Awaiting signed-in verification" until `docs/MANUAL_QA.md` records a real run.
