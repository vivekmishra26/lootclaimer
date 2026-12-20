# Phase 3 report: Popup UI shell

## What was built

- React popup: header with product name, live status and unclaimed badge; Health button with problem dot; auto-claim switch and Claim now / Check now button; tabs Games | Settings | Activity; Games list with store chips, Free now / Coming next sections, cards with image, title, store, end date, state and buttons; Settings with per-store toggles, login link and login indicator, frequency, preferred hour, list-only, notifications, skip rules, per-store extras; Health dialog with Try again and Copy problem report; Activity log; Pending redemptions; Welcome card; light/dark CSS variables; 360 px width with narrow-screen full-width layout.
- Live updates via `browser.storage.onChanged` (`hooks/useStorageValue.ts`).
- No emoji or icon fonts: `components/Icon.tsx` inline SVGs.

## Commands run

- `npm run compile`: exit 0.
- `npm test`: 10 files, 125 tests passed at the end of Phase 4 (popup component tests: 85 tests passed at the end of Phase 3).
- `npm run build` and `npm run build:firefox`: both succeed.

## Playwright smoke test

- `tests/smoke/popup-smoke.mjs` was written and the Playwright Chromium binaries downloaded.
- **Could not run in this VM**: Chromium fails to start because system libraries (`libglib-2.0.so.0`, `libnss3`, ...) are missing and the VM has no root to install them (`sudo` is blocked).
- Marked `MANUAL_VERIFY_NEEDED`: run `npm run build && node tests/smoke/popup-smoke.mjs docs/screens/popup-phase3.png` on a desktop with Playwright system dependencies.
- UI was not viewed in a browser. Component render tests in happy-dom pass.

## Self-Diff (Phase 3 vs reference popup components)

| Behavior / edge case in reference | Present in mine? | Evidence | Action taken |
|---|---|---|---|
| Filter chips only for stores with games | Yes | `core/gameView.ts` `storesWithGames`, `tests/unit/popup.test.tsx` | - |
| Claimed cards sort last | Yes | `sortGameViews`, popup test | - |
| List-only labels ("Check now", Open + Claim) | Yes | `entrypoints/popup/App.tsx`, `GameCard.tsx`, popup test | - |
| Skipped mature shows amber reason, region-blocked notice | Yes | `GameCard.tsx`, popup test | - |
| Health dialog, Try again hidden in list-only, problem report | Yes | `components/HealthDialog.tsx` | - |
| Welcome card on first open | Yes | `components/WelcomeCard.tsx` (`!welcomeDismissed && lastRun === null`) | - |
| Pending redemptions with dismiss | Yes | `components/PendingRedemptions.tsx` | - |
| Light/dark, focus states, aria-live | Yes | `entrypoints/popup/style.css`, `App.tsx` | - |
| Notification permission asked on enable, silent start | Yes | `core/notify.ts`, `App.tsx` `toggleNotifications` | - |
