# LootClaimer

LootClaimer is a Chrome and Firefox extension. It checks selected game stores for games that are **free to keep right now**, and claims them into your own accounts in the browser you are already signed in to.

Supported stores in this version:

| Store | Free listing | Claim |
|---|---|---|
| Epic Games Store | public promotions API | product page tab, "Get" and checkout walk |
| Steam | free-to-keep search page | page's own `/freelicense/` form |
| GOG | giveaway section of the store home page | giveaway claim from the gog.com page |
| IndieGala | freebies page | add-to-library request from the product page |
| Prime Gaming (Amazon Luna) | Luna claims GraphQL | claims page, plus code redemption on GOG, Microsoft Store and Legacy Games |
| itch.io | free games page | "Download or claim" on the game page |

> **Disclaimer:** LootClaimer is an unofficial project. It is not affiliated with Epic Games, Valve/Steam, GOG, IndieGala, Amazon, itch.io or any other store. Automated claiming may be restricted by a store's terms of service. Use it at your own risk.

## What it does

- **Auto-claim on a schedule**: every hour, every 6 hours, every 12 hours, or once a day at a preferred hour. The first automatic run waits 30 minutes after install so you can log in first. Pressing **Claim now** cancels that wait.
- **Claim now / Check now** with live progress and a badge of unclaimed free games.
- **Games tab**: "Free now" and "Coming next" sections, store filter chips, cards with state: "In library", "Claim", "Open", "Skipped: mature content", "Skipped: review score below N%", "Not available in your region".
- **Settings**: per-store on/off toggles (host access is asked only when you turn a store on), frequency, preferred hour, list-only mode, notifications, skip rules, per-store extras.
- **Login state** per store (signed in / signed out / unknown) with a Log in link.
- **List-only mode**: lists everything, claims nothing. Cards have "Open" and "Claim" buttons if you want to claim one by hand.
- **Health panel**: per-store status, last result, "Try again", and one-click **Copy problem report** (scrubbed: no emails, tokens, cookies, URL queries or codes).
- **Codes to redeem**: Prime Gaming codes that could not be redeemed automatically stay listed with Retry, Open and Dismiss.
- **Activity log**: local only, last 300 lines.

## Install from a zip

Build or download the zips first (see Development). They are written to `dist/`:

- `dist/lootclaimer-<version>-chrome.zip`
- `dist/lootclaimer-<version>-firefox.zip`
- `dist/lootclaimer-<version>-sources.zip`

### Chrome / Chromium / Edge (unpacked)

1. Run `npm run build` (or unzip the Chrome zip to a folder).
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Press **Load unpacked** and choose `dist/chrome-mv3`.
5. Open the extension popup. Turn on a store in **Settings** and allow access when the browser asks.
6. Press **Claim now**. Keep the tab signed in to the stores you want.

### Firefox (temporary add-on)

1. Run `npm run build:firefox` (or unzip the Firefox zip).
2. Open `about:debugging#/runtime/this-firefox`.
3. Press **Load Temporary Add-on** and choose `dist/firefox-mv2/manifest.json`.
4. Temporary add-ons stay until Firefox restarts. For a permanent install, the zip must be signed on addons.mozilla.org.

## Permissions explained

| Permission | Why |
|---|---|
| `storage` | saves your settings, game lists, claim records and the local activity log |
| `tabs` | opens claim and redeem tabs in the background, closes them when done, brings a tab to the front for a captcha |
| `scripting` | registers store content scripts at runtime after you grant that store's host access |
| `alarms` | schedule automatic checks and retries |
| `notifications` (optional) | tells you about new free games when you turn notifications on |
| `https://store.steampowered.com/*`, `https://store-site-backend-static-ipv4.ak.epicgames.com/*` | install-time hosts: Steam listing + core Steam content script, and the public Epic promotions API |
| Everything else (optional) | requested only when you turn on the matching store: `store.epicgames.com`, `www.gog.com`, `freebies.indiegala.com`/`www.indiegala.com`, Luna/Prime hosts, `account.microsoft.com`/`www.microsoft.com`, `legacygames.com`, `itch.io`/`*.itch.io` |

LootClaimer never asks for, reads, stores, logs or sends passwords, cookies, tokens or payment data. It uses the browser session you already have.

## Safety rules the code enforces

- It never spends money. An Epic claim clicks a paid confirmation label ("Place Order", "Complete Order", "Pay", "Purchase") only when the order total reads exactly free ("Free" or a zero amount). Any priced or unclear total aborts the claim and reports it.
- It never clicks "In Library", "Buy Now" or paid buttons on Epic or Steam.
- It does not solve or bypass captchas or security checks. It brings the tab to the front, shows a notice, waits up to 10 minutes for you, then continues.
- It makes requests only to the stores themselves. There is no telemetry, no analytics and no remote code.

## FAQ and troubleshooting

**A store says "Store page changed".** The store changed its page markup. Open the store page signed in, copy the problem report from Health, and file an issue. The parser to fix is in `adapters/<store>/`.

**A captcha appeared during an Epic claim.** Epic sometimes shows hCaptcha on checkout. LootClaimer brings the tab to the front with a notice. Pass the captcha and the claim continues by itself.

**A Cloudflare "Just a moment" check appeared.** Pass it in the open tab. The claim resumes after the page reloads. If the tab was closed or the browser restarted, the claim stops safely and is tried again later.

**Why did nothing happen right after install?** Automatic claims wait 30 minutes. Press **Claim now** to start at once. Also check that the store is turned on in Settings and that you are signed in there.

**A game is listed but not claimed.** Check the card: "In library" means it is done; amber text is a skip rule; "Not available in your region" is a region block. In list-only mode nothing is claimed automatically.

**A Prime Gaming code is in "Codes to redeem".** Either the target store is off, its access was not granted, the store is Epic/Amazon (redeem by hand), or the code could not be auto-redeemed. Press **Retry** or **Open**.

**A Prime offer was not found.** The Luna GraphQL query may have changed. See `docs/MANUAL_QA.md`.

## Development

Requirements: Node 24+, npm 10+.

```bash
npm ci
npm run dev            # Chrome dev build
npm run dev:firefox    # Firefox dev build
npm run compile        # TypeScript type check
npm test               # Vitest unit and component tests
npm run build          # Chrome MV3 build -> dist/chrome-mv3
npm run build:firefox  # Firefox MV2 build -> dist/firefox-mv2
npm run zip            # Chrome zip
npm run zip:firefox    # Firefox zip
npm run canary         # live signed-out store parser check
node scripts/permission-diff.mjs dist/chrome-mv3/manifest.json dist/firefox-mv2/manifest.json release/permissions-snapshot.json
node scripts/assert-extensible.mjs HEAD
node tests/smoke/popup-smoke.mjs docs/screens/popup-phase3.png   # needs Chromium system libraries
```

Project layout: `entrypoints/` (background, popup, one content script per store), `core/` (framework and helpers), `adapters/<store>/` (one folder per store), `components/` (React popup parts), `config/`, `public/`, `tests/fixtures/<store>/` (dated page captures), `tests/unit/`, `tests/canary/`, `docs/`.

Adding a store means: a new folder in `adapters/<store>/`, one line in `core/registry.ts`, an optional permission group in `core/accessGroups.ts`, a thin content script in `entrypoints/<store>.content.ts`, fixtures and tests. See `docs/ARCHITECTURE.md`.

## Docs

- `docs/ARCHITECTURE.md`: how the pieces fit
- `docs/DECISIONS.md`: one-line decisions and intentional omissions
- `docs/MANUAL_QA.md`: signed-in checklist per store
- `docs/PRIVACY.md`: privacy statement
- `docs/STORE_LISTING.md`: store listing text drafts
- `docs/phases/PHASE_<N>_REPORT.md`: per-phase build reports

## License

MIT. See `LICENSE`. The code is original. A GPL-3.0 project was studied for behavior and architecture only; no source, comments or identifiers were copied.
