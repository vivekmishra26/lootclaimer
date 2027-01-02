# LootClaimer 1.6.2 local reliability audit

## Decision

- **Chrome MV3 — CONDITIONAL for local testing.** Chromium 156 passed. Branded Chrome 159 did not expose the unpacked extension worker and rejected the test loading method. Its runtime remains unverified.
- **Firefox MV2 — CONDITIONAL for local testing.** Firefox 153.8 ESR ran the built extension in fresh temporary profiles. The automated Firefox flow covers owned items only.
- **Public release — NO-GO pending live checks.** No signed-in store sessions, real claims, real code redemptions or personal profiles were used here. Verify approved accounts, live eligibility, ownership and cleanup in both browsers before publishing. Real browser upgrades, suspension during checkout, localized stores, containers and other browsers remain unverified.

The baseline was a modified checkout at 23f5a60 with local work beyond the older status notes. The candidate includes the working tree. This pass changed no popup presentation, permissions, settings defaults or release version. Review was local. CodeRabbit cloud analysis was not run. No independent human review or third-party security certification is implied.

## Findings and repairs

| Reproduction | Change and evidence |
| --- | --- |
| Initial compile and test run | 20 TypeScript errors and 12 failures out of 700 tests. Fixed visibility callback argument handling, staging deadline narrowing and redemption ID capture. Corrected simulation clocks, tab states, mock tokens and result assertions. |
| Save fails after a submitted result | Same-worker Recover now moves the affected attempt to explicit review instead of waiting for a second report. Simulation 17 verifies one dispatch. A process loss can still require deadline recovery. |
| Claim All page loads after a listing refresh or deadline | Recheck the current offer, eligibility, redemption destination and deadline before assigning work. Refuse late dispatch. Tests in queueBrowser and queueRecovery cover the stale session window. |
| Sign-out during navigation | Browser tests exposed a regression in the new checks. A signed-out page now gets only a verification lease, with no claim or code. Skip before dispatch is recorded as skipped. Cancellation after dispatch remains unconfirmed. Tested both timings separately. |
| GOG localized homepage and rejected codes | Normalize root paths correctly. Preserve only allowlisted redemption feedback across result updates. |
| itch.io account panel | Recognize the additional user panel selector in both the listing and tab checks. Existing verification holds remain. |
| Chromium setup, navigation and automatic fixtures | Model unknown versus explicit sign-out separately, assert the actual permission message, and supply the required discount and synthetic session field. The automatic test asserts the exact single simulated POST. |
| Epic personal checkout | Existing integration tests verify no automatic age or agreement acceptance, confirmation after iframe replacement, preservation of explicit pause and a bounded watch. Human consent remains required. |

## Store evidence

Public checks are signed-out canaries, separate from browser fixtures. The general Chromium scan also covered access and sign-in guidance for nine stores. A dash means no store-specific browser claim flow was tested.

| Store | Public listing or probe | Chromium 156 | Firefox ESR |
| --- | --- | --- | --- |
| Epic | Promotions passed. PC, Android and iOS discount requests blocked | Consent tested in DOM integration only | — |
| Steam | Search passed | Manual queue, simulated free license, ownership, price conflict, skip and recovery | Manual and alarm queues with four owned fixtures per run |
| GOG | Store state passed | — | — |
| IndieGala | Timed out then passed | — | — |
| Prime Gaming | Luna page marker passed, eligibility unverified | Health display fixture, stale eligibility unit coverage | — |
| itch.io | Timed out then passed | — | — |
| Fab | Offer window passed | — | — |
| Fanatical | English cards passed | Manual offer and sign-in controls | — |
| Ubisoft Connect | Free-offer filtering passed | Manual offer and sign-in controls | — |

## Verification and reproduction

1. Use a clean copy of the candidate source. Run `npm ci`, `npm run compile`, `npm test -- --maxWorkers=4`. All 704 tests passed in 44 files with zero failures or skips. The DOM environment emitted canvas warnings. The 22 mixed simulations and two Epic integration tests passed three further runs using `npm test -- --maxWorkers=2 tests/unit/epicPersonalCert.integration.test.ts tests/unit/mixedQueueSim.test.ts`.
2. Run `npm run build`, `npm run build:firefox` and `npm run lint:firefox`. Firefox had zero errors, notices or warnings. Run `node scripts/diff-manifest.mjs`, `node scripts/permission-diff.mjs dist/chrome-mv3/manifest.json dist/firefox-mv2/manifest.json release/permissions-snapshot.json` and `node scripts/list-network-hosts.mjs`. Permission snapshot matched. All 20 hosts accounted for. npm audit reported zero known dependency vulnerabilities. CSS, claims, site, workflow, repository health, registry and diff checks passed.
3. Run `npm run e2e` and `npm run e2e:NAME` for setup, queue, automatic, skip, review, navigation, ownership, discovery, theme and giveaways. Repeat queue, automatic and skip twice more. Final Chromium results were 17 passes, zero failures. Recovery peaked at one task tab. Each scheduled test observed two owned games and one simulated license submission. Conflicting price produced no submission. Navigation covered 320, 360 and 400 px. Theme checks covered all tabs and Health.
4. With Selenium, websocket-client, Firefox and geckodriver available run `python3 scripts/e2e/firefox-queue.py` three times. All three passed with exactly four fixture product visits per run, no intercepted writes and no remaining task tabs. A dead proxy blocks external store connections. Background listing responses are synthetic.
5. Run `npm run canary -- --reporter=verbose`. Initial results were 8 passed, 2 failed on connection timeouts and 3 skipped. Both timeouts passed with `npm run canary -- --reporter=verbose -t 'IndieGala|itch.io'`. Across attempts 10 distinct checks passed, including one error-class check. Three optional Epic listings remain blocked.

No reliable live completion times or success rates can be inferred from these results. Keep CAPTCHA, personal consent, account challenges and uncertain purchases under user control. Never replay an uncertain submission just to clear a paused queue.
