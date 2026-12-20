# Phase 5 report: Steam adapter

## What was built

- `adapters/steam/list.ts`: fetch of the free-to-keep search page, `parseSteamSearch` with `node-html-parser` (priced rows dropped via `data-price-final`, `.ds_owned` excluded, `?snr=` stripped, traits from `data-ds-tagids`/`data-ds-descids`, empty container = no results, missing container = `StoreChangedError`), review score lookup for the skip rule, login state reader.
- `adapters/steam/freeLicense.ts`: -100% purchase block detection, free-license POST with origin + `/freelicense/` path validation, login-redirect detection.
- `adapters/steam/claim.content.ts`: age gate answered once (sessionStorage mark; second time = store changed), signed-out and owned detection, no-free-offer reporting.
- `entrypoints/steam.content.ts`: manifest content script (core host).
- Live fixtures: `tests/fixtures/steam/search-free-2026-12-20.html` (real search, 2 rows: one priced, one free) and `app-24010-2026-12-20.html`.

## Checks

- `npm run compile`: exit 0.
- `npm test`: 13 files, 173 tests passed after Phase 6 (Steam suite: 22 tests).
- `npm run build` / `build:firefox`: pass (see final report).

## Self-Diff (reference `steamGames.ts`, `steamFreeLicense.ts`, `steamAgeCheck.ts`, `steam.content.ts`)

| Behavior | Mine | Evidence |
|---|---|---|
| priced row dropped, ds_owned excluded, query stripped | Yes | `tests/unit/steam.test.ts` |
| missing container => StoreChangedError, empty => [] | Yes | steam test |
| POST only same-origin store.steampowered.com /freelicense/ | Yes | `addFreeLicenseInMainWorld` tests |
| login redirect => signed-out | Yes | steam test |
| age gate answered once then store-changed | Yes | `answerSteamAgeGate` test |
| no free offer reported | Yes | claim flow test |
| MAIN-world injection | No (isolated-world same-origin fetch) | See DECISIONS |
