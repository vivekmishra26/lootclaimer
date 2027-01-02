# Manual QA checklist (signed in)

Items are added as phases land. Each item is marked `MANUAL_VERIFY_NEEDED` when it needs a real signed-in session.

## Phase 1

- None.

## Phase 3

- `MANUAL_VERIFY_NEEDED`: run `node tests/smoke/popup-smoke.mjs docs/screens/popup-phase3.png` with Playwright system deps installed; confirm the popup renders at 360 px with no console errors and toggle dark mode.
- `MANUAL_VERIFY_NEEDED`: on Firefox Android (or 320 px window), open the popup and confirm full-width layout and no hover-only controls.

## Phase 4 (Epic)

- `MANUAL_VERIFY_NEEDED`: sign in at store.epicgames.com, enable Epic Games, press Check now and choose Claim. Expected: a background tab opens the product page with `?lang=en-US`, the "Get" button is clicked, the checkout finishes, the card shows "In library".
- `MANUAL_VERIFY_NEEDED`: with a paid (not free) game page, confirm no claim is made and health shows "Store page changed: ... buy button".
- `MANUAL_VERIFY_NEEDED`: when hCaptcha appears on checkout, confirm the tab comes to the front with the in-page notice and the order completes after you pass it.
- `MANUAL_VERIFY_NEEDED`: when Cloudflare "Just a moment" shows, pass it and confirm the claim continues after the reload.

## Phase 5 (Steam)

- `MANUAL_VERIFY_NEEDED`: sign in at store.steampowered.com, enable Steam, press Check now and choose Claim on a free-to-keep game. Expected: "Add to Account" is posted through `/freelicense/` and the card shows "In library".
- `MANUAL_VERIFY_NEEDED`: visit an age-gated free game; confirm the extension pauses and leaves all age fields untouched. Complete the check yourself. Review the library if navigation interrupts the task.
- `MANUAL_VERIFY_NEEDED`: set a Steam review threshold (for example 70) and confirm a game below it shows "Skipped: review score below 70%".

## Phase 6 (GOG, IndieGala)

- `MANUAL_VERIFY_NEEDED`: signed in on gog.com, enable GOG and press Check now and choose Claim. Expected: the giveaway game (Circle Empires at capture time) is claimed and shows "In library".
- `MANUAL_VERIFY_NEEDED`: signed in on freebies.indiegala.com, enable IndieGala and claim a freebie. Expected: "claimed" or "already owned" and the card shows "In library".

## Phase 7 (Prime Gaming + redemptions)

- `MANUAL_VERIFY_NEEDED`: sign in with Prime, enable Prime Gaming, press Check now and choose Claim. Expected: the claims page opens in a background tab, the offer card's "Get game" is clicked, an internal offer shows "In library".
- `MANUAL_VERIFY_NEEDED`: claim an external offer (GOG, Microsoft Store, Legacy Games). Expected: the code is revealed, saved in "Codes to redeem", and auto-redeemed on the target store when it is enabled and allowed; otherwise the code stays listed with Retry/Open/Dismiss.
- `MANUAL_VERIFY_NEEDED`: confirm the GraphQL query returns offers when signed in. If health reports "Store page changed: Luna response has no items list", update `LUNA_FREE_GAMES_QUERY` in `adapters/primegaming/api.ts`.
- `MANUAL_VERIFY_NEEDED`: from a region with a regional Luna host, confirm the redirect is detected and Prime works after the host is granted.
- `MANUAL_VERIFY_NEEDED`: remove host access for a store while it is enabled; confirm the store is skipped and the health dialog shows the problem.

## Phase 9 (itch.io)

- `MANUAL_VERIFY_NEEDED`: sign in at itch.io, enable itch.io (grant `itch.io` and `*.itch.io` when asked), press Check now and choose Claim on a free game. Expected: the game page opens, "Download or claim" is clicked, then "No thanks, just take me to the downloads", and the card shows "In library".
- `MANUAL_VERIFY_NEEDED`: confirm the itch.io store appears in Settings and as a filter chip after the first check.

## Firefox (U2) manual check

1. `npm run build:firefox && npm run firefox:run` (or `about:debugging` -> Load Temporary Add-on -> `dist/firefox-mv2/manifest.json`).
2. Open the popup: it must show the UI. On Firefox below 140 the add-on is not installable (declared minimum is 140).
3. Click a store toggle in Settings and accept the Firefox permission prompt. If the popup closes, reopen it: the store must be on and `browser.contentScripts.register` (visible in about:debugging -> Inspect) must list the store script.

## Check now (U4) manual checks

1. On a fresh install, Check now should open Setup and explain how to enable a store.
2. Grant access using a store button. Confirm denial is visible and a successful grant does not claim.
3. With Auto-claim enabled, Check now still only lists offers. Confirm scheduled claims respect the per-store switch.
4. In List only, verify scheduled scans never claim and manual single-game Claim remains available.
5. Press Check now twice quickly. Expect one scan and a 30-second countdown.
6. Press Cancel during a scan: the scan stops and the summary says "Check cancelled."
7. No free games anywhere: the Games tab shows "No free games right now".
8. Settings -> Appearance -> Show cover images off: reload the popup and confirm no image requests (DevTools Network) and letter fallbacks on cards.

## Queue recovery / 1.3.0 testing release (2026-12-25)

Automated evidence is isolated simulation and Chromium fixtures, not signed-in acquisition evidence. No real checkout or redemption was submitted.

Pending human checks, in a normal browser with an account you own:

1. Load the Chrome unpacked build or Firefox ZIP temporarily through about:debugging. Grant each desired optional store from Settings. Firefox packages are unsigned; marketplace signing/submission remains separate.
2. Enable list-only mode and use one Epic free offer, then one Steam free-to-keep offer. Verify the displayed free offer/zero total before allowing the normal flow. Confirm each acquisition independently in the store library and record browser/version, offer, timestamp and outcome here.
3. For sign-in or CAPTCHA, complete it yourself on the existing tab. Use Continue on tab only after the challenge is complete. A changed document may require closing the tab and checking the library before explicit retry; do not bypass a challenge.
4. During a two-game queue, close/reopen the popup, pause/resume, and cancel. Confirm only one extension task tab exists, and ordinary browsing tabs remain untouched. Test worker suspension and browser restart with a task open. Ambiguous recovery must pause.
5. For an unconfirmed result, first check the store library. Close the task tab yourself if ownership cannot be proven, select Recover, then Resume for remaining work. Use Retry after checking library only if you confirmed the game is still unowned. A retry deadline cannot be overridden.
6. If storage/browser APIs fail, use Recover after resolving the browser problem. Do not clear extension storage while an acquisition is in progress. No scheduled or bulk automatic replay should occur.
7. Verify GOG/IndieGala/itch.io and Prime separately before marking them signed-in tested. Prime's API shape remains unconfirmed. Microsoft iframe-only redemption is manual under the top-frame assignment guard. Keep pending codes until the target store independently confirms redemption.

Results: **all signed-in steps remain pending**. Native permission prompt behavior and Firefox loading/restart are also pending this phase.

## First-install setup regression (2026-12-26)

- Install into a fresh Chrome profile. Open the popup: Setup starts at Stores and automatic claiming is off.
- Check now before enabling a store: guidance appears and setup stays available.
- Allow one optional store: accept the native permission dialog, confirm enabled state. Repeat with denial: visible explanation, no queue. No new install-time permissions.
- Navigate Next/Back and close/reopen popup: step persists. Hide/Finish and reopen through Setup / How it works.
- Open sign-in, sign in on the store website, then reopen popup. Verify detected status updates; if not, reload the store page and Check now. Never type credentials into extension UI.
- Claim with missing access or detected sign-out: clear store-specific guidance and no queued jobs. For Claim all, one blocked store prevents the whole request.
- Unknown sign-in: explicit acknowledgement permits the claim tab to check; it is not evidence of successful login or acquisition.
- Check now, Retry store, and granting access must not claim games even if automatic claiming was previously enabled.

Automated fixture coverage is in `npm run e2e:setup`; accepting a real native prompt and signing in are still manual checks.

## 1.3.3 navigation and controls

1. During a scan and again during a queue, open Library, Settings and Activity. Confirm the scanner, setup and ring disappear. Return to Games and check current progress.
2. Change frequency in Settings. Disable automatic claims for a store and confirm it stays enabled for scheduled listing. Switch to List only and check that the master automatic switch is visibly disabled.
3. Check a store without offers and return via Show all stores. Test a denied notification request, a refused store check, an expired offer and a clipboard failure.
4. Test each available redemption provider with a non-sensitive fixture. Check that Open uses a fixed store address, a denied permission preserves the code, and Keep code cancels removal.
5. Test installed toolbar popup sizing and native optional access in each target browser. See STATUS.md for the limits of automated coverage.

## 1.3.4 ownership and theme

1. Run `npm run e2e:theme` and `npm run e2e:ownership` after building Chromium. These tests use local sample records.
2. With a real signed-in account, check one already-owned offer and one new, free-to-keep offer. Confirm the exact title in the store's own library. Repeat on the other browser. Stop at any unresolved price, consent or account challenge.
3. Check Games, Library and Activity again after reopening the popup. A repeat scan must not increase the new-claim total. Check Prime code redemption separately at the destination store.
4. Select dark mode on a light system, then reverse the choices. Confirm Health, its sticky Close button, dropdown menus, and the four tabs remain readable.
