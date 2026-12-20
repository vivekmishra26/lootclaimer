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
