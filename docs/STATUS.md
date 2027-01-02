# Store status

This is the one-page truth table for what LootClaimer has actually been tested against. The source of truth for the details is [MANUAL_QA.md](MANUAL_QA.md).

Status values used here:

- **Fixture-tested**: the listing parser and page logic are tested against saved store pages and synthetic fixtures in `tests/unit/`. Fixture results alone do not establish a signed-in acquisition.
- **Awaiting signed-in verification**: a real signed-in claim or login check still has to be done by the maintainer on a normal desktop browser.

| Store | Free listing | Claim flow | Status | Notes |
|---|---|---|---|---|
| Fanatical | Open English store tabs | User reviews and claims on Fanatical | Live Firefox scan, no qualifying offer | Sample cards tested. An open store tab is required. |
| Ubisoft Connect | US Free Offers catalog | User reviews and claims on Ubisoft | Live Firefox scan, no qualifying offer | Paid offers, free weekends, starter access and trials are excluded. |
| Epic Games Store | Public promotions API, tested against a live capture from 2026-12-20 | Product page, then checkout walk with a free-total guard | Awaiting signed-in verification | Signed-in checkout reached personal certification. No acquisition confirmed |
| Steam | Free-to-keep search page, tested against a live capture from 2026-12-20 | The page's own `/freelicense/` form from an isolated world | Awaiting signed-in verification | Fixture-tested; signed-in claim and age gate not yet run |
| GOG | Giveaway section of the GOG home store state, tested against a live capture from 2026-12-20 | Review giveaway consent on GOG | Manual | Signed-in giveaway required marketing consent |
| IndieGala | Freebies listing page, tested against a live capture from 2026-12-20 | Product ownership check before adding | Signed-in ownership detected | Eight existing games, no new acquisition |
| Prime Gaming (Amazon Luna) | Luna claims GraphQL query written from the documented shape | Claims page, then code reveal and auto-redeem on GOG, Microsoft Store or Legacy Games | Awaiting signed-in verification | Query shape itself is unconfirmed (see MANUAL_QA); the Firefox offer request returned HTTP 403 |
| Fab | Public limited-time listing | Guarded direct add or user license review | Awaiting signed-in verification | All license tiers must be discounted to zero |
| itch.io | Free games page, tested against a live capture from 2026-12-20 | "Download or claim" on the game page | Awaiting signed-in verification | Shipped in v1.0.0; signed-in claim not yet run |

## 1.6.1 session and layout audit

- In an existing Firefox profile, the Luna sign-in check succeeded while the listing request returned HTTP 403. My Collection did not provide offer cards. Opening Claim Games and checking again synced seven offers for manual review. The listing API, membership and acquisition remain separate checks.
- Firefox confirmed Fanatical sign-in. The Ubisoft Store widget reported signed out. A separate signed-out browser also displayed a hidden Logout link. LootClaimer ignores that link. A positive Ubisoft widget state has only been tested with a fixture.
- All nine listing checks showed OK in that Firefox profile, including public offers available without an account. No acquisition was attempted during these session checks.
- Games, Library, Settings, Activity and Health passed checks for horizontal overflow at 320, 360 and 400 pixels. The Chromium accessibility and theme checks passed. Chrome navigation and manual-store controls were tested with local fixtures.

## 1.6.0 local release candidate audit

The earlier Firefox profile scan found all nine stores enabled and no eligible new claim. Auto Claim was off in that profile. The candidate tests used temporary profiles and left that preference unchanged.

| Store | Earlier Firefox scan | Candidate check and limits |
|---|---|---|
| Epic Games | Six library matches and one offer under review | Main promotions parsed. Epic blocked the optional PC, Android and iOS discount requests. Personal certification remains a user step. |
| Steam | No offer | Search parsed. Both browser builds submitted one simulated zero-price license each during scheduled tests. |
| GOG | One owned offer | Store state parsed. Marketing consent requires review on GOG. |
| IndieGala | Eight library matches | Freebies parsed. Tests cover session and product mismatch, existing ownership and a lost response. |
| Prime Gaming | Seven manual offers after an HTTP 403 | Public Luna page parsed. The authenticated offers API and code redemption remain unverified. |
| itch.io | 36 downloads without eligible claims | Listing parsed. Tests exclude download-only links, hidden ownership and unrelated claim links. |
| Fab | Three library matches | Limited-time listing parsed. Automatic claims require confirmed free license tiers. |
| Fanatical | No matching offer | Read rendered English product cards in Chromium. An open tab is required. Key collection stays manual. |
| Ubisoft Connect | No matching offer | US catalog parsed. Eligible offers open for manual review. |

### Test evidence

- 553 unit tests across 41 files passed. A nine-store fixture checks that Claim All and scheduled filtering choose the same six eligible stores and exclude GOG, Fanatical and Ubisoft.
- All 11 Chromium browser scripts passed, including recovery, cancellation, skipping, a conflicting price, protected retries, library updates, theme and manual giveaways. The fresh-profile scan reported eight access prompts and one signed-out store.
- Google Chrome 159 and Firefox 153 ESR ran the production extension against simulated Steam responses in isolated profiles. Chrome exercised sign-out, recovery, cancel and Claim All. Firefox exercised Claim All on two already-owned offers. Both scheduled tests recorded ownership and one simulated free license with no duplicate POST.
- The signed-out live suite passed ten tests including the error-class check. Three optional Epic requests were skipped. The public checks do not establish login or acquisition.
- Type checking, browser manifest comparisons, permission snapshot, repository, workflow, website, CSS and claims checks passed. Firefox lint reported zero errors, warnings and notices. npm audit reported zero known vulnerabilities. The historical extensibility comparison was skipped because its reference commit was unavailable.

### Before public distribution

Still required for signed-in assurance are fresh zero-cost acquisitions on the final builds, reconciliation against each account library and a live Prime eligibility check. Preserve all confirmation and security prompts. The local archives are unsigned. Firefox distribution requires signing. No store submission or GitHub publication is part of this audit.

## Firefox live check on the patched 1.5.7 build

All seven stores were enabled and the extension reported seven signed-in sessions. A fresh scan returned no eligible Steam or GOG offer. The GOG parser now distinguishes the page from nested section data. Luna returned HTTP 403 on the offer request. The itch.io grid showed downloads with no full discount. Earlier uncertain acquisitions stayed under review.

Claim All queued three Fab assets. One was recognized as already owned. The other two showed a library link on the product page, but the extension paused for license review because of an embedded CAPTCHA frame. Both tasks were skipped. The new read-only check has automated coverage. No new signed-in acquisition was confirmed.

## What is tested in CI

- Unit and component tests: `npm test` (Vitest, fake browser storage, axe with color-contrast disabled in jsdom).
- Signed-out live canary: `npm run canary` (stores that answer 401/403/429 or a Cloudflare challenge are skipped, not failed).
- Built manifest checks: `scripts/permission-diff.mjs`, `tests/unit/manifestGuard.test.ts`, `tests/unit/firefoxManifest.test.ts`.
- Firefox add-on lint: `npm run lint:firefox` (`web-ext lint` with warnings treated as errors since 1.3.4).

## What is not tested in CI

- Signed-in claiming on any store (awaiting signed-in verification by the maintainer).
- Live store network in the end-to-end check. `npm run e2e` uses real Chromium with the production build but without granted optional hosts; stores show `access needed` or `none` there. `npm run e2e:live` exists for a manual live run.

## Check now (1.2.0)

- **Fixture-tested**: every listed store adapter, run through `checkAll` unit tests with fake adapters (all ok, one store fails, signed out, access needed, cancel, auto-claim on/off, list-only, store toggle off, no games, cooldown, attach to a running scan, same-host serialization, stale lists).
- **Live smoke (Epic, Steam)**: not run in this session. The Epic and Steam endpoints are public, but their real HTTP responses were not recorded here.
- **Awaiting signed-in verification**: real claims and login checks on every store, and the native permission prompt click-through.

## Queue recovery / 1.3.0 testing release

- Durable shared coordinator covers individual, bulk, scheduled and retry claims plus queued code redemptions. Persistence, restart, stale reports, cancellation, human handoff, closure failure and cooldowns have isolated regression coverage.
- A real Chromium fixture test (all HTTP(S) intercepted locally) checks sign-out handoff, popup reopening, cancellation and one live task tab. It does not establish a successful signed-in claim.
- Missing/ambiguous Epic checkout totals are refused. Steam ambiguous responses and Prime timeout-after-click outcomes are unconfirmed rather than successful.
- Redirects, reloads and ownership uncertainty can require manual tab closure/library review. This is deliberate protection against repeated checkouts. Microsoft iframe-only redemption is not automated.
- Public packages are developer/testing builds. Firefox packages are unsigned. Signed-in QA and browser-store publication remain pending; see MANUAL_QA.md.

## First-install guidance

- Persistent in-popup store access → sign-in → scan/claim walkthrough, with Setup available after dismissal.
- Manual Check now and Retry store only scan. Automatic claiming is off on new installs.
- Missing permission and known sign-out block claims before queueing. Unknown sign-in requires explicit acknowledgement in the popup and remains subject to store-page checks.
- Chromium fixture coverage: fresh install, denied access, saved navigation and signed-out bulk rejection. See [phase evidence](phases/FIRST_INSTALL.md). Native permission acceptance and real signed-in claims remain unverified.

## 1.3.3 popup and reliability audit

The Games tab owns setup, scanning and queue progress. A Chromium reproduction before the change showed all three on Library, Settings and Activity. The navigation regression exercises switching away during a queue, keyboard navigation, narrow layouts, persistent settings, the scheduled alarm, clipboard denial, Health retry feedback and clearing Activity. Run `npm run e2e:navigation` after the Chrome build. The browser fixtures run in temporary profiles with sample records.

Desktop Firefox also ran the popup with a temporary add-on. Coverage included all four tabs, active progress visibility, theme persistence, clearing Activity and Escape in Health. This does not establish Firefox Android, Edge, Brave or real account behavior.

The security pass covered store link boundaries, offer eligibility, checkout totals, redemption links, age prompts, the permission snapshot and dependency advisories. Production dependency audit reported zero advisories. The full toolchain audit reported 21 (5 low, 3 moderate, 13 high). Live signed-in claims, provider-specific redirects, native grant acceptance and marketplace signing remain pending.

## 1.3.4 release candidate

The full dependency audit and production audit reported zero known vulnerabilities. Firefox lint reported zero errors, warnings and notices. The build disables React's dynamic raw HTML property and checks that the guard remains in both packages. No extra host access is required.

Chromium coverage includes all four tabs, Health, explicit and system themes, and a simulated Steam page showing both an owned item and a claim button. The test expects zero submissions, one Library entry and one Activity entry. The local Library is a record of discoveries in this browser profile, not a sync of all games on every account. A claimed Prime offer does not prove redemption in another store. Live sign-in, actual claims and Firefox signing are still pending.

## 1.4.0 candidate verification

Public pages captured on 2026-12-27 yielded seven Epic PC sale cards at 100% off and three limited-time Fab assets with all license tiers free. Android and iOS returned no matching cards. The command-line check encountered blocked Epic discount requests. A matching public listing already open in the browser can supply fallback cards. That fallback has synthetic coverage.

Steam activation and Fab license selection are manual. Signed-in claims, wheel rewards, redemptions, Firefox Android installation and comparative success rates remain unverified. Navigation and common controls use 21 locale catalogs. Some setup and error text remains English.

## 1.4.1 candidate

The popup guide contains ten topics with direct navigation. Automated tests use synthetic Steam activation and Fab pages. Sign-in, license selection, real key activation, signed-in Fab markup and mobile claims remain unverified. An unavailable purchase panel or changed form must stop the task. Steam key activation requires manual agreement review.

## 1.5.0 verification scope

Steam exclusions, Library filters, CSV exports and Epic retry handling have automated coverage. Live signed-in claims and mobile-only redemption remain unverified.

## 1.5.1 session checks

GOG, Fab, Luna and itch.io have signed-out Firefox checks in a separate test profile with test host grants. Positive account signals are fixture-tested. Real signed-in claims remain unverified.

## 1.5.2 verification and account checks

An isolated Chromium session without the extension reached a verification screen at the direct itch.io login URL. The free games page opened normally. In a temporary Firefox test profile with fixture host grants, the public Fab and itch.io pages showed signed-out status. Simulated account menus changed both results to signed in. A Chromium fixture confirmed the verification pause, same-item page replacement and explicit continuation with zero submissions. Actual user sign-in, passing the site's verification and claiming remain unverified.

## 1.5.3 queue skipping

The Chromium fixture skips a waiting game, reopens the popup, skips the active game at a sign-in hold and checks that the last game alone reaches Library when its page reports ownership. No live store request is submitted.

## 1.5.4 offer review and checkout checks

Chromium fixtures cover a conflicting Steam price, toolbar count, bulk exclusion and an explicit retry ending in an already-owned response. A temporary Firefox profile exercised review, retry and skip with a simulated saved queue. Epic checkout tests use synthetic pages. No signed-in claim or comparative success rate was measured.

## 1.5.5 Firefox staging

In a temporary Firefox profile with store traffic blocked, eight new task tabs initially lacked their final URL. The 1.5.4 queue paused on the first game. With the fix, three consecutive tasks reached the navigation phase. The test manually closed each of the first two offline tabs and resumed the queue. No signed-in claim was submitted.

## 1.5.6 cancellation and session checks

A Chromium fixture exercises Recover, cancellation, popup reload and a new Claim all. The first uncertain game remains under review while the second is recognized as owned. Simulated account checks cover missing itch.io and Fab tabs, expiry and explicit sign-out. No live account claim was submitted.

## 1.5.7 Firefox queue test

A temporary Firefox profile used simulated Steam pages from a local fixture server. A redirect at game five previously stalled the queue. All 15 simulated owned games reached Library after the fix, without submitting any claim. That fixture did not test signed-in stores.

## Firefox signed-in retest on the patched 1.5.7 build

All seven stores were enabled. The new scan recognized six sessions. Luna returned 403 and the open claims page supplied seven links for manual review. Membership and account linking remain unknown. Steam had no offers and the 36 itch.io listings were downloads without evidence of a giveaway.

The library contained all three current Fab assets after a rescan. Claim All processed eight existing IndieGala games without a pause and all eight appeared in Library. GOG reported the giveaway unclaimed and required marketing consent. Epic reached a zero-price checkout with personal age certification. No new acquisition was confirmed.

A second Firefox retry reached the Epic age certification, displayed instructions and paused for user action. The extension did not accept the certification.

On a subsequent Firefox check, Luna’s collapsed profile menu contained a Sign out control. Settings showed Signed in after Check sign-in, and a fresh full scan retained that state. Seven offers remained manual because the account menu cannot establish Prime membership or per-game eligibility.

The Firefox Health retest reproduced an unknown error alongside seven successful Luna listings. After the fix, Check sign-in and Check now both recorded seven manual offers, Signed in and healthy status. The fallback still needs an open Luna claims page. It does not establish eligibility or submit a claim.
