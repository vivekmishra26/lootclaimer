# Manual QA checklist (signed in)

Items are added as phases land. Each item is marked `MANUAL_VERIFY_NEEDED` when it needs a real signed-in session.

## Phase 1

- None.

## Phase 3

- `MANUAL_VERIFY_NEEDED`: run `node tests/smoke/popup-smoke.mjs docs/screens/popup-phase3.png` with Playwright system deps installed; confirm the popup renders at 360 px with no console errors and toggle dark mode.
- `MANUAL_VERIFY_NEEDED`: on Firefox Android (or 320 px window), open the popup and confirm full-width layout and no hover-only controls.

## Phase 4 (Epic)

- `MANUAL_VERIFY_NEEDED`: sign in at store.epicgames.com, enable Epic Games, press Claim now. Expected: a background tab opens the product page with `?lang=en-US`, the "Get" button is clicked, the checkout finishes, the card shows "In library".
- `MANUAL_VERIFY_NEEDED`: with a paid (not free) game page, confirm no claim is made and health shows "Store page changed: ... buy button".
- `MANUAL_VERIFY_NEEDED`: when hCaptcha appears on checkout, confirm the tab comes to the front with the in-page notice and the order completes after you pass it.
- `MANUAL_VERIFY_NEEDED`: when Cloudflare "Just a moment" shows, pass it and confirm the claim continues after the reload.

## Phase 5 (Steam)

- `MANUAL_VERIFY_NEEDED`: sign in at store.steampowered.com, enable Steam, press Claim now on a free-to-keep game. Expected: "Add to Account" is posted through `/freelicense/` and the card shows "In library".
- `MANUAL_VERIFY_NEEDED`: visit an age-gated free game; confirm the age gate is answered once and the claim completes, and that a second age gate is reported as a store change.
- `MANUAL_VERIFY_NEEDED`: set a Steam review threshold (for example 70) and confirm a game below it shows "Skipped: review score below 70%".

## Phase 6 (GOG, IndieGala)

- `MANUAL_VERIFY_NEEDED`: signed in on gog.com, enable GOG and press Claim now. Expected: the giveaway game (Circle Empires at capture time) is claimed and shows "In library".
- `MANUAL_VERIFY_NEEDED`: signed in on freebies.indiegala.com, enable IndieGala and claim a freebie. Expected: "claimed" or "already owned" and the card shows "In library".

## Phase 7 (Prime Gaming + redemptions)

- `MANUAL_VERIFY_NEEDED`: sign in with Prime, enable Prime Gaming, press Claim now. Expected: the claims page opens in a background tab, the offer card's "Get game" is clicked, an internal offer shows "In library".
- `MANUAL_VERIFY_NEEDED`: claim an external offer (GOG, Microsoft Store, Legacy Games). Expected: the code is revealed, saved in "Codes to redeem", and auto-redeemed on the target store when it is enabled and allowed; otherwise the code stays listed with Retry/Open/Dismiss.
- `MANUAL_VERIFY_NEEDED`: confirm the GraphQL query returns offers when signed in. If health reports "Store page changed: Luna response has no items list", update `LUNA_FREE_GAMES_QUERY` in `adapters/primegaming/api.ts`.
- `MANUAL_VERIFY_NEEDED`: from a region with a regional Luna host, confirm the redirect is detected and Prime works after the host is granted.
- `MANUAL_VERIFY_NEEDED`: remove host access for a store while it is enabled; confirm the store is skipped and the health dialog shows the problem.

## Phase 9 (itch.io)

- `MANUAL_VERIFY_NEEDED`: sign in at itch.io, enable itch.io (grant `itch.io` and `*.itch.io` when asked), press Claim now on a free game. Expected: the game page opens, "Download or claim" is clicked, then "No thanks, just take me to the downloads", and the card shows "In library".
- `MANUAL_VERIFY_NEEDED`: confirm the itch.io store appears in Settings and as a filter chip after the first check.
