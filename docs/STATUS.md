# Store status

This is the one-page truth table for what LootClaimer has actually been tested against. The source of truth for the details is [MANUAL_QA.md](MANUAL_QA.md).

Status values used here:

- **Fixture-tested**: the listing parser and page logic are tested against saved store pages and synthetic fixtures in `tests/unit/`. No signed-in claim has been run in this repository's build environment.
- **Awaiting signed-in verification**: a real signed-in claim or login check still has to be done by the maintainer on a normal desktop browser.

| Store | Free listing | Claim flow | Status | Notes |
|---|---|---|---|---|
| Epic Games Store | Public promotions API, tested against a live capture from 2026-12-20 | Product page, then checkout walk with a free-total guard | Awaiting signed-in verification | Fixture-tested; signed-in checkout, captcha and Cloudflare resume not yet run |
| Steam | Free-to-keep search page, tested against a live capture from 2026-12-20 | The page's own `/freelicense/` form from an isolated world | Awaiting signed-in verification | Fixture-tested; signed-in claim and age gate not yet run |
| GOG | Giveaway section of the GOG home store state, tested against a live capture from 2026-12-20 | Giveaway claim from the gog.com page | Awaiting signed-in verification | Fixture-tested; signed-in claim not yet run |
| IndieGala | Freebies listing page, tested against a live capture from 2026-12-20 | Add-to-library request from the product page | Awaiting signed-in verification | Fixture-tested; signed-in claim not yet run |
| Prime Gaming (Amazon Luna) | Luna claims GraphQL query written from the documented shape | Claims page, then code reveal and auto-redeem on GOG, Microsoft Store or Legacy Games | Awaiting signed-in verification | Query shape itself is unconfirmed (see MANUAL_QA); listing not yet run against a signed-in Luna response |
| itch.io | Free games page, tested against a live capture from 2026-12-20 | "Download or claim" on the game page | Awaiting signed-in verification | Shipped in v1.0.0; signed-in claim not yet run |

## What is tested in CI

- Unit and component tests: `npm test` (Vitest, happy-dom, fake browser storage).
- Signed-out live canary: `npm run canary` (stores that answer 401/403/429 or a Cloudflare challenge are skipped, not failed).
- Built manifest checks: `scripts/permission-diff.mjs`, `tests/unit/manifestGuard.test.ts`.

## What is not tested in CI

- Signed-in claiming on any store.
- Popup rendering in a real browser (this build environment has no browser system libraries). A headless DOM render test covers the four main popup states, but a human visual check is still pending. Run `npm run screenshots` locally to capture the popup.
