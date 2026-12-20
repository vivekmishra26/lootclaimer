# Phase 6 report: GOG + IndieGala adapters

## What was built

- GOG: `parseGogGiveaway` handles the live Dec 2026 store-state shape (`sections.gog/v1/pages/...` with `body.sections` entries `sectionType: GIVEAWAY_SECTION` and section payload under `.../sections/<id>`), plus the documented `page.sections` shape. Missing script/sections/product => `StoreChangedError`; no giveaway or expired => null. Status/claim mapping in `giveaway.ts`; claim runs from the gog.com content script; redeem helpers (React-safe input setter, Continue/Redeem clicks, `.success-message` or owned-id diff, code never dropped).
- IndieGala: `parseIndieGalaFreebies` for `.products-col-inner` cards (title, link, image UUID product id), add-to-library POST mapping (ok/added/login, 404 => NetworkError), CSRF reader, adult-check dismissal, login-state detection for both subdomains.
- Runtime content scripts for both, optional permission groups already declared.
- Live fixtures: `tests/fixtures/gog/home-2026-12-20.html` (Circle Empires giveaway), `tests/fixtures/indiegala/freebies-2026-12-20.html` (8 cards).

## Checks

- `npm run compile`: exit 0; `npm test`: 13 files, 173 tests passed (GOG 14 tests, IndieGala 12 tests).

## Self-Diff (reference `gogGiveaway.ts`, `gog.content.ts`, `indieGalaGiveaway.ts`, `indiegala.content.ts`, `indiegalaWheel.content.ts`)

| Behavior | Mine | Evidence |
|---|---|---|
| GOG state parsing incl. live shape | Yes | `tests/unit/gog.test.ts` |
| GOG claim mapping `{}`, already claimed, 401/403, odd body | Yes | gog test |
| GOG redeem controlled input setter | Yes | gog test |
| IndieGala list + claim mapping ok/added/login, 404 => NetworkError | Yes | `tests/unit/indiegala.test.ts` |
| Permission gating | Yes | `tests/unit/permissions.test.ts` |
| IndieGala daily wheel | No (toggle stored, inert) | Recorded in DECISIONS |
