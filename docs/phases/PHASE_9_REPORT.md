# Phase 9 report: Extensibility proof (itch.io)

## What was built

- New store **itch.io** added through the Section 4.2 path only:
  - `adapters/itch/list.ts` (`parseItchFree` for `https://itch.io/games/free`, live fixture `tests/fixtures/itch/free-2026-12-20.html`: `.game_cell` rows with `data-game_id`, `.game_title .title`, link, lazy image, description; missing grid => `StoreChangedError`, empty grid => no games).
  - `adapters/itch/claim.content.ts` (page flow: "Download or claim" button, "No thanks, just take me to the downloads" confirmation, owned/signed-out detection). Best-effort: `MANUAL_VERIFY_NEEDED` for the signed-in claim.
  - `adapters/itch/index.ts` metadata, `entrypoints/itch.content.ts` runtime-registered content script.
  - One registry line in `core/registry.ts`; optional permission group `itch` (already declared, widened to `https://*.itch.io/*` so game subdomains get the content script).
  - Tests: `tests/unit/itch.test.ts`, canary case, popup and settings pick the store up from the registry automatically.
- No edits to runner, scheduler, claim queue, popup components or background logic. The popup shows itch.io in Settings and store chips automatically.

## Commands run

- `npm run compile`: exit 0.
- `npm test`: 18 files, 214 tests passed.
- `npm run build` / `npm run build:firefox`: pass.
- Permission snapshot updated (itch optional origins added), `permission-diff` OK.
- `node scripts/assert-extensible.mjs HEAD`: OK (see final output).

## Self-Diff

| Behavior | Mine | Evidence |
|---|---|---|
| adding a store = adapter folder + registry line + fixtures + tests + optional group | Yes | `assert-extensible.mjs` |
| popup shows new store without component edits | Yes | registry-driven `ADAPTERS` |
| live list parser verified on live page | Yes | `tests/fixtures/itch/free-2026-12-20.html`, canary |
| signed-in claim verified | No | `MANUAL_VERIFY_NEEDED` |

## Why itch.io

Chosen over Humble/Fanatical/Ubisoft because its free listing page is public and stable, the claim flow is login-based and stays on itch.io, and no payment data is involved.
