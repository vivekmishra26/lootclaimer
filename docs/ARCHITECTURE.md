# Architecture

## Shape

```
entrypoints/
  background.ts            thin wiring: alarms, messages, claim queue, tab lifecycle
  popup/                   React popup (index.html, main.tsx, App.tsx, style.css)
  <store>.content.ts       thin WXT content-script entrypoints (steam is manifest; others registration: 'runtime')
core/
  types.ts                 PlatformId, FreeGame, ListResult, ClaimOutcome, AdapterCtx, ContentCtx
  adapter.ts               StoreAdapter + StoreClaimScript contracts
  registry.ts              ADAPTERS: the only list of stores
  accessGroups.ts          core hosts, optional host groups, runtime content-script definitions
  manifest.ts              build hook: keeps install-time hosts at the core two, makes the rest optional
  permissions.ts           gating (enabled + granted), enable/disable, pending permission completion
  runtimeScripts.ts        scripting.registerContentScripts sync after grants change
  scheduler.ts             daily/hourly due logic, alarms, first-install grace, offline retry
  runner.ts                runChecks(): lock, per-store isolation, filters, fallback tabs
  claimQueue.ts            sequential queue, Epic pause, other-store spacing, waitForTabToClose with keep-alive
  attempts.ts              retry intervals (24 h, 3 h near the end), claimed/attempt/unavailable records
  loginState.ts            tri-state login records (null = unknown, never signed out)
  health.ts                error classification -> health status and text
  skipRules.ts             mature content + Steam review threshold
  storage.ts               typed schema, defaults, migrateState, runMigrations
  notify.ts                optional notifications, seen record cap, silent start
  problemReport.ts         scrubbed diagnostics text
  pendingRedemptions.ts    add/remove/keep pending codes (code-never-lost invariant)
  redeemGeneric.ts         generic redeem-form filler for Microsoft Store and Legacy Games
  contentBridge.ts         shared content-script handshake (ready -> assignment -> claim/redeem -> report)
  messaging.ts             typed message union and helpers
  log.ts                   ring buffer activity log (max 300)
  errors.ts                StoreChangedError, NetworkError, StoreRefusedError, classifyError, httpGet
adapters/<store>/          list, claim.content, parsers, metadata, index
components/                React components used by App.tsx
```

## Run lifecycle

`background.startRun(opts)` -> `runChecks(opts, deps)`:

1. The run lock is set before any await, so two clicks cannot start two runs.
2. State is read. A store is runnable only if its toggle is on **and** its host group is granted.
3. For each runnable adapter: `list(ctx)` -> save games, login state, health ok -> `filterClaimable` (claimed, attempted and not due, region-unavailable, unknown eligibility, skip rules) -> hand claimable games to the claim queue. In list-only mode nothing is queued.
4. A failing store records health and never stops other stores. A `StoreRefusedError` or `StoreChangedError` with a `listFallbackUrl` opens the fallback tab; a network error does not.
5. New games go to the notification hook (silent unless the user enabled notifications). The summary is saved as `lastRun`. If nothing was reachable (all network errors), an offline retry alarm is set for 30 minutes.

## Claim queue and tabs

- The background opens a background tab and stores `PendingTab { platform, game | redeem }` keyed by tab id.
- The content script sends `claimTabReady` (runtime message). The background answers with the assignment. Normal browsing gets no assignment and the content script stays quiet.
- The content script runs the store claim, then sends `claimReport` with a `ClaimOutcome`. The background records the outcome, logs it, updates health and closes the tab. Needs-user outcomes keep the tab open and bring it to the front.
- Epic claims are strictly one at a time with a random 30-90 s pause; the per-tab hard cap is 15 minutes. Other stores open tabs 3 s apart without waiting.
- `waitForTabToClose` calls `browser.tabs.get` at most every 3 seconds during long waits to keep the MV3 service worker alive.
- A content script may report `failed: reload-once` (Steam age gate, Epic reload rule). The background keeps the tab open; after reload the content script asks again and the pending assignment is still there.

## Outcomes to storage

| Outcome | Record |
|---|---|
| claimed / already-owned | mark claimed, login true, health ok, attempt cleared |
| signed-out | login false, health auth, close tab |
| unavailable-region | mark unavailable, close tab |
| priced | health changed ("not free, claim aborted"), close tab |
| needs-user (captcha/gate/security/age) | health auth, tab to front, tab stays open |
| store-changed | health changed, close tab |
| failed | health unknown, close tab |

## Permissions

- Install-time: `storage`, `tabs`, `scripting`, `alarms`, `declarativeNetRequestWithHostAccess`; hosts: `https://store.steampowered.com/*` and `https://store-site-backend-static-ipv4.ak.epicgames.com/*` only.
- Optional: `notifications`; all other hosts, grouped in `core/accessGroups.ts` (epicStore, gog, indieGala, primeGaming, microsoft, legacyGames, itch, steamApi).
- `wxt.config.ts` `build:manifestGenerated` runs `withOptionalHostAccess`: MV3 moves runtime matches into `optional_host_permissions`; MV2 (Firefox) puts the core hosts in `permissions` and all optional origins in `optional_permissions`.
- Turning a store on calls `permissions.request` first (user gesture). A pending marker is stored before the request so Firefox can finish the toggle in the background if the popup closes.
- `syncRuntimeContentScripts` registers or unregisters `content-scripts/<id>.js` after permission changes and on startup. Steam is the only manifest content script.

## Storage

One `StorageSchema` in `core/storage.ts` with `schemaVersion` and `migrateState` (fills new keys, converts legacy claimed arrays to timestamp maps, merges partial settings). `runMigrations` writes back on install, update and startup. Keys: settings, enabled, games, claimed, attempts, unavailable, loginState, health, pendingRedemptions, activityLog, lastRun, installedAt, installedVersion, totalClaimed, seenGames, pendingPermission, primeHost, runState, lastPrimeFallback, gracePending, welcomeDismissed.

## Adapter contract

```ts
interface StoreAdapter {
  id: PlatformId; displayName: string;
  accessGroup: AccessGroupId | null;
  contentMatches: string[]; loginUrl: string;
  list(ctx: AdapterCtx): Promise<ListResult>;
  claimMode: 'tab' | 'api' | 'redeem-via-other-store';
  listFallbackUrl?: string;
  parsers: Record<string, (input: string) => unknown>;
  loginStateFromDocument?: (doc: Document) => boolean | null;
  claimUrl?: (game: FreeGame) => string;
  extraFlags?: ...;
}
```

Parsers are pure functions over strings and are reused by the live canary. Adapter folders own all store-specific selectors, labels and endpoints. Nothing outside `adapters/` names a store, except labels in `core/gameView.ts` and `components`.

## Testing

- `tests/unit/*.test.ts(x)`: Vitest with happy-dom; storage uses the fake browser from `wxt/testing`. Fixtures live in `tests/fixtures/<store>/` with capture dates.
- `tests/canary/stores.canary.ts` (`npm run canary`): runs parsers against the live signed-out stores; blocked answers are skipped.
- `scripts/permission-diff.mjs`: built manifests vs `release/permissions-snapshot.json`.
- `scripts/assert-extensible.mjs`: checks the Phase 9 commit stayed inside adapter paths.
- `tests/smoke/popup-smoke.mjs`: loads the built Chrome extension and screenshots the popup (needs Chromium system libs).
