<p align="center">
  <img src="assets/brand/banner.png" alt="LootClaimer: Never miss a free game again. Chrome, Firefox, open source." width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/github/actions/workflow/status/vivekmishra26/lootclaimer/checks.yml?branch=main&amp;label=checks" alt="checks workflow status" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license" /></a>
  <a href="https://github.com/vivekmishra26/lootclaimer/releases"><img src="https://img.shields.io/github/v/release/vivekmishra26/lootclaimer?include_prereleases&amp;label=release" alt="latest release" /></a>
  <img src="https://img.shields.io/badge/browsers-Chrome%20%7C%20Firefox-2f6df6" alt="Chrome and Firefox" />
  <img src="https://img.shields.io/badge/tracking-none-1a7f4b" alt="No tracking" />
  <img src="https://img.shields.io/badge/PRs-welcome-ffc53d" alt="PRs welcome" />
</p>

<p align="center">
  <a href="https://buymeacoffee.com/vivek.mishra"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-support%20LootClaimer-ffc53d" alt="Buy me a coffee" /></a>
</p>

# LootClaimer

Never miss a free game again. LootClaimer is a browser extension for Chrome and Firefox that checks the stores you choose for games that are **free to keep right now**, and claims them into the accounts you are already signed in to.

## Contents

- [Why](#why)
- [Screenshots](#screenshots)
- [Features](#features)
- [Supported stores](#supported-stores)
- [Install](#install)
- [Quick start](#quick-start)
- [How it works](#how-it-works)
- [Permissions](#permissions)
- [Privacy](#privacy)
- [FAQ](#faq)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Support the project](#support-the-project)
- [Disclaimer](#disclaimer)
- [License](#license)

## Why

Stores give away free-to-keep games every week, but each giveaway lasts only a few days and lives on a different store page. LootClaimer checks them on your schedule and claims what is free, using the browser session you already have. No passwords, no API keys, no developer server.

## Screenshots

Screenshots coming soon. The popup captures are generated with `npm run screenshots` on a desktop with Playwright browser libraries installed and will be added to `docs/screens/` with the next release. Nothing is shown here until real captures exist. A human visual check of the popup in a real browser is still pending; see [docs/MAINTAINER_TODO.md](docs/MAINTAINER_TODO.md).

## Features

| | Feature |
|---|---|
| 1 | **Auto-claim on a schedule**: every hour, every 6 hours, every 12 hours, or once a day at your preferred hour. The first run waits 30 minutes after install so you can log in; pressing Claim now cancels the wait. |
| 2 | **Claim now / Check now** with live progress and a badge that counts unclaimed free games. |
| 3 | **Games tab**: "Free now" and "Coming next" sections, store filter chips, and clear states for every card. |
| 4 | **Per-store switches**: every store starts off. Turning one on asks for that store's host access only. |
| 5 | **Login state** per store with a Log in link, plus a Health panel with Try again and Copy problem report. |
| 6 | **List-only mode**: list everything and claim nothing. Cards get Open and Claim buttons for manual use. |
| 7 | **Skip rules**: skip mature content and Steam games below your review score threshold. |
| 8 | **Optional notifications** when a new free game appears. |
| 9 | **Codes to redeem**: Prime Gaming codes that were not redeemed automatically stay listed with Retry, Open and Dismiss. |
| 10 | **Local activity log** of the last 300 lines. Nothing leaves your browser. |

## Supported stores

Status comes from [docs/STATUS.md](docs/STATUS.md). A store is "Fixture-tested" when parsers and page logic pass tests against saved store pages. It becomes "Signed-in tested" only after a real signed-in run is recorded in [docs/MANUAL_QA.md](docs/MANUAL_QA.md).

| Store | What it claims | Mechanism | Status |
|---|---|---|---|
| Epic Games Store | Weekly free games | Product page and checkout walk with a free-total guard | Fixture-tested; awaiting signed-in verification |
| Steam | Free-to-keep games | The page's own `/freelicense/` form | Fixture-tested; awaiting signed-in verification |
| GOG | Giveaway games | Claim on the gog.com page | Fixture-tested; awaiting signed-in verification |
| IndieGala | Freebies | Add-to-library request from the product page | Fixture-tested; awaiting signed-in verification |
| Prime Gaming (Amazon Luna) | Prime offers and codes | Claims page, code reveal, auto-redeem on GOG, Microsoft Store and Legacy Games | Fixture-tested; awaiting signed-in verification |
| itch.io | Free games | "Download or claim" on the game page | Fixture-tested; awaiting signed-in verification |

## Install

### From a release zip

1. Download `lootclaimer-1.1.1-chrome.zip` or `lootclaimer-1.1.1-firefox.zip` from the [releases page](https://github.com/vivekmishra26/lootclaimer/releases), and check `SHA256SUMS.txt`.
2. **Chrome, Chromium or Edge**: unzip the Chrome package, open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose the unzipped folder.
3. **Firefox**: open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on** and choose `manifest.json` inside the unzipped Firefox folder. Temporary add-ons last until Firefox restarts. A permanent Firefox install needs the package signed on addons.mozilla.org.
4. Open the LootClaimer popup, turn on a store in **Settings**, allow access when the browser asks, then press **Claim now**.

### Browser stores

- Chrome Web Store: coming soon.
- Firefox Add-ons (AMO): coming soon.
- Microsoft Edge Add-ons: coming soon.

Store buttons on the [landing page](https://vivekmishra26.github.io/lootclaimer/) stay disabled with "Coming soon" until the listing URLs are added to `site/stores.json`. No link is shown before it exists.

### Build from source

Requirements: Node 24 (see `.nvmrc`) and npm 10 or newer.

```bash
git clone https://github.com/vivekmishra26/lootclaimer.git
cd lootclaimer
npm ci
npm run build          # Chrome MV3 -> dist/chrome-mv3
npm run build:firefox  # Firefox MV2 -> dist/firefox-mv2
```

Load `dist/chrome-mv3` as an unpacked extension in Chrome, or `dist/firefox-mv2/manifest.json` as a temporary add-on in Firefox.

## Quick start

1. Sign in to the stores you want in this browser: Epic Games Store, Steam, GOG, IndieGala, Prime Gaming, itch.io.
2. Install LootClaimer and pin it to the toolbar.
3. Open the popup, go to **Settings**, turn on your stores and pick a schedule.
4. Press **Claim now**. Keep the browser open while it works; claims open in background tabs and close when done.

The first automatic run waits 30 minutes after install so you have time to log in. Claim now starts immediately. If a captcha or security check appears, the tab comes to the front and waits for you.

## How it works

```mermaid
flowchart LR
  S[Schedule or Claim now] --> B[Background worker]
  B --> A[Store adapters: list free games]
  A --> Q[Claim queue]
  Q --> T[Background tab opens store page]
  T --> C[Store content script claims the game]
  C --> R[Result saved in local storage]
  P[Popup] <--> B
  P <--> R
```

The background worker checks each enabled store through its adapter (see [docs/ADDING_A_STORE.md](docs/ADDING_A_STORE.md)), filters games you already have, and queues new ones. The claim queue opens the store page in a background tab, where a small content script clicks the store's own free claim controls and reports back. The popup reads results from local storage and sends commands to the worker. Details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Safety rails

- **Never pays.** A paid confirmation button is never clicked. On Epic, the order is confirmed only when the total reads exactly free, and any price aborts the claim.
- **No credentials.** No passwords, cookies, tokens or payment data are read, stored, logged or sent. Claims use your existing browser session.
- **No captcha bypass.** A captcha or security check brings the tab to the front, shows a notice and waits a bounded time for you.
- **No telemetry.** The only network requests go to the stores you turn on. The scrubbed problem report reaches GitHub only when you submit an issue.
- **Minimal permissions.** Only two store hosts are install-time. Every other host is optional and requested when you enable its store.

## Permissions

| Permission or host | Why |
|---|---|
| `storage` | Settings, game lists, claim records, pending codes and the local activity log |
| `tabs` | Opens and closes background claim tabs, brings a tab to the front for a captcha |
| `scripting` | Registers store content scripts at runtime after you grant that store's host access |
| `alarms` | Runs the schedule and retries |
| `declarativeNetRequestWithHostAccess` | Sets the Epic request language header on the granted Epic host for the free-total check |
| `notifications` (optional) | New free game alerts, asked only when you turn notifications on |
| `https://store.steampowered.com/*`, `https://store-site-backend-static-ipv4.ak.epicgames.com/*` | Install-time: Steam store and the public Epic promotions API |
| Optional store hosts | Requested only when you turn on Epic store page, Steam API, GOG, IndieGala, Prime Gaming, Microsoft Store, Legacy Games or itch.io |

Full table with what breaks without each item: [docs/PERMISSIONS.md](docs/PERMISSIONS.md).

## Privacy

LootClaimer keeps its records in your browser and sends nothing to the developer. Requests go only to the stores you enable. The Buy Me a Coffee and GitHub links open third-party sites only when you click them. Read the full [PRIVACY.md](PRIVACY.md), including the list of every host in the shipped code.

## FAQ

**Does it need an API key?**
No. There is no account, no key and no developer server. LootClaimer uses the browser session you already have with each store.

**Will it buy games or spend money?**
No. It never clicks a buy, purchase or subscribe button. On Epic it confirms an order only when the total is exactly free; any other total aborts the claim.

**Why does it open tabs?**
Store claims need the store's own page, its scripts and your session. LootClaimer opens a background tab, the content script claims the game, and the tab closes. Epic claims run one at a time with a pause; other stores are spaced 3 seconds apart.

**A captcha appeared. What now?**
Pass it in the tab that came to the front. LootClaimer does not solve captchas; it shows a notice and waits up to 10 minutes, then continues by itself.

**Why did nothing happen right after install?**
The first automatic run waits 30 minutes so you can log in first. Press **Claim now** to start at once. Also confirm the store is turned on and you are signed in there.

**Is this allowed by the stores?**
LootClaimer is unofficial. It acts only in your own browser with your own accounts, and it never bypasses security checks. Automated claiming may still be restricted by a store's terms of service. Check the terms of the stores you use and claim at your own risk.

**Does it work when the browser is closed?**
No. Scheduled checks and claims run while the browser is open. A missed run happens at the next browser start if it is due.

**Does it work on Firefox for Android?**
The manifest allows Firefox Android 120 and newer and the popup is responsive, but it has not been tested on Android yet. It is on the roadmap.

**My store is not supported. How do I add it?**
Open a "New store request" issue, or follow [docs/ADDING_A_STORE.md](docs/ADDING_A_STORE.md). The itch.io adapter is a complete worked example of a store adapter.

**Is any data sent to you?**
No. See [PRIVACY.md](PRIVACY.md). The problem report is scrubbed on your device, copied to your clipboard, and only posted if you submit the GitHub issue yourself.

**What happens to Prime Gaming codes that cannot be redeemed automatically?**
They stay in "Codes to redeem" with Retry, Open and Dismiss. Codes are stored locally and never appear in a problem report.

## Troubleshooting

Captcha waiting, Cloudflare loops, signed-out detection, slow Firefox checkout, worker sleep, reading the activity log and copying a problem report are covered in [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md). For anything else, open an issue from the popup Health panel or the [issues page](https://github.com/vivekmishra26/lootclaimer/issues).

## Roadmap

- [ ] Signed-in QA on all six stores, recorded in `docs/MANUAL_QA.md`
- [ ] Popup screenshots from a real browser
- [ ] Store listings on Chrome Web Store, Firefox Add-ons and Edge Add-ons
- [ ] More stores (open a "New store request" issue)
- [ ] Localization beyond English
- [ ] Firefox for Android check

## Contributing

Contributions are welcome: new store adapters, parser fixes, docs and translations. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first. The hard rules: no credentials handling, no captcha bypass, no tracking, no new install-time permissions. Security reports go through [SECURITY.md](SECURITY.md).

## Support the project

- [Buy me a coffee](https://buymeacoffee.com/vivek.mishra) if LootClaimer saved you some games. The link is optional and never shown as a popup or a store-page injection; it can be hidden with `SUPPORT.enabled = false` in `config/links.ts`.
- Star the [repository on GitHub](https://github.com/vivekmishra26/lootclaimer) and share it with friends.

## Disclaimer

LootClaimer is unofficial and not affiliated with, endorsed by or sponsored by Epic Games, Valve, GOG, IndieGala, Amazon, itch.io or any other store. Store names are used only to describe which stores LootClaimer supports. All trademarks belong to their owners. Automated claiming may be restricted by a store's terms of service. Use at your own risk.

## License

[MIT](LICENSE) © 2026 vivekmishra26. The code is original clean-room work.
