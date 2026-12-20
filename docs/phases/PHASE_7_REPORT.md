# Phase 7 report: Prime Gaming (Luna) + redemptions

## What was built

- `adapters/primegaming/api.ts`: csrf-key extraction (verified on the live signed-out claims page fixture `tests/fixtures/primegaming/claims-home-2026-12-20.html`), GraphQL `currentUser { isSignedIn isAmazonPrime }` + FREE_GAMES items parser (unknown eligibility stays `unknownEligibility`, never unclaimed), external link store detection (GOG, Microsoft, Legacy Games, Epic, Amazon, other), redeem URL builder, regional host redirect handling with single-host optional permission stored in `primeHost`.
- `adapters/primegaming/claim.content.ts`: claims-page card lookup, "Get game" click, code extraction from a visible dialog, code sent to background before the claim is reported; login state reader.
- Background (`entrypoints/background.ts`): full wiring of runner, claim queue, tab assignments, outcome recording, pending redemptions (code saved first, then auto-redeem when the target store is on and allowed), redeem reports, retry/dismiss, badges, alarms, first-install grace, permissions sync, login reports.
- Redeem content scripts: GOG (`adapters/gog/redeem.ts`), Microsoft and Legacy Games (`core/redeemGeneric.ts`); Epic/Amazon handoff keeps the code in the pending list.
- `core/pendingRedemptions.ts` with `applyRedemptionResult` and `keepPendingForManual`.

## Checks

- `npm run compile`: exit 0.
- `npm test`: 14 files, 192 tests passed (Prime + pending suite: 18 tests).
- `npm run build` / `npm run build:firefox`: pass. Manifest: install-time hosts only Steam store + Epic API on both browsers (Firefox MV2 keeps core hosts in `permissions`, all others in `optional_permissions`).

## Self-Diff (reference `primeGamingApi.ts`, `primeGamingGiveaway.ts`, `primegaming.content.ts`, `redeemCode.ts`, `pendingRedemptions.ts`, `microsoft.content.ts`, `legacygames.content.ts`)

| Behavior | Mine | Evidence |
|---|---|---|
| csrf scrape from claims page | Yes | `tests/unit/prime.test.ts` + live fixture |
| signed-out / no-Prime / ok states | Yes | prime test |
| unknown eligibility never treated as unclaimed | Yes | prime test, `filterClaimable` |
| regional redirect + single-host permission | Partial (detects, stores host, asks user to re-toggle) | `listPrime`; see DECISIONS |
| external platform detection | Yes | prime test |
| code-never-lost invariant | Yes | pending tests |
| controlled input setter | Yes | gog test |
| exact captured GraphQL query text | Not captured (signed in only) | `LUNA_FREE_GAMES_QUERY` written from the spec; `MANUAL_VERIFY_NEEDED` |
| Prime fallback tab Thursday/Friday rule | No | Recorded in DECISIONS |
