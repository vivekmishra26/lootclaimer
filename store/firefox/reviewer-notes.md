# Firefox reviewer notes

## How to build from the sources zip

Full instructions are in `docs/BUILDING.md` inside the sources package. Short version:

1. Use Node.js 24.22.1 and npm 11.19.1.
2. Unzip `lootclaimer-1.1.1-sources.zip` and run `npm ci`.
3. Run `npm run build:firefox`. The unsigned MV2 add-on is written to `dist/firefox-mv2/`.
4. Run `npm run release` to create `lootclaimer-1.1.1-firefox.zip` and `SHA256SUMS.txt` again.

The build is offline after `npm ci`. No remote code is downloaded at build time or at runtime. Dev-only packages (tests, icon rendering, brand image rendering) are not part of the add-on package.

## What each content script does

| Script | Registered | Purpose |
|---|---|---|
| `content-scripts/steam.js` | Declared in the manifest for `https://store.steampowered.com/*` | The only install-time content script. On a browser tab it does nothing unless the background assigns it a claim. For an assigned Steam game it reads the page price and age gate and submits the page's own `/freelicense/` form from the page's isolated world. |
| `content-scripts/epic.js` | Runtime, after the user grants `https://store.epicgames.com/*` | Claims an assigned Epic product: finds Get, walks checkout, and confirms only when the order total reads exactly free. It never clicks paid buttons. For a captcha it shows a notice and waits. |
| `content-scripts/gog.js` | Runtime, after the user grants `https://www.gog.com/*` | Checks GOG status and leaves giveaway consent to the user. Can redeem a Prime code when enabled. |
| `content-scripts/indiegala.js` | Runtime, after the user grants IndieGala hosts | Adds an assigned freebie to the library from the product page. |
| `content-scripts/primegaming.js` | Runtime, after the user grants Prime hosts | Claims an assigned Prime offer on the claims page and reveals an external code. |
| `content-scripts/microsoft.js` | Runtime, after the user grants Microsoft hosts | Redeems a Prime code on Microsoft Store. |
| `content-scripts/legacygames.js` | Runtime, after the user grants Legacy Games hosts | Redeems a Prime code on Legacy Games. |
| `content-scripts/itch.js` | Runtime, after the user grants itch.io hosts | Clicks Download or claim and the confirmation on an assigned itch.io game page. |

Every content script uses the same handshake (`core/contentBridge.ts`): it sends `claimTabReady` to the background and acts only when the background answers with an assignment for that tab. On normal browsing tabs there is no assignment and the script does nothing. Scripts never read or send cookies, passwords or tokens.

## Runtime content-script registration and optional permissions

- The manifest requests only `storage`, `tabs`, `scripting`, `alarms`, `declarativeNetRequestWithHostAccess`, optional `notifications`, and the two install-time hosts (`https://store.steampowered.com/*`, `https://store-site-backend-static-ipv4.ak.epicgames.com/*`).
- Every other store host is in `optional_permissions`. The add-on requests a group only from a click on that store's switch in the popup. Nothing is requested at install and nothing is requested in the background without that user action.
- After a grant, the background calls `browser.scripting.registerContentScripts` for the matching store script, scoped to the granted matches. When access is missing, the script is unregistered and the store is skipped.
- Regional Luna hosts are added to an optional group only after a Luna redirect is detected; the user must turn Prime Gaming on again to grant the new host.

## Test accounts

No test accounts are provided. LootClaimer signs in nowhere and stores no credentials; it uses whatever session the reviewer already has.

Signed-out behavior:

- After install, no store is enabled. The popup shows the Games tab with a short welcome card and every store as "Login unknown" in Settings.
- Enabling a store asks for that store's host permission. If it is granted, pressing Claim now fetches the public listing. A store that needs a login shows "Sign in needed" in the Health panel with a Log in link, and no claim tab is opened for signed-out games.
- The activity log records each step locally.

What needs a login:

- Claiming on every store requires a signed-in session in the same Firefox profile. Epic checkout, Steam free license, GOG giveaway, IndieGala, Prime Gaming and itch.io claims cannot complete without a store login.
- Signed-out listing is fixture-tested for Steam, GOG, IndieGala, itch.io and Epic (public API). Prime Gaming needs a signed-in Prime session for its claims request. Signed-in claiming is still pending for every store.

## Safety checks a reviewer can confirm in the code

- No `cookies` permission and no cookie API use.
- No `<all_urls>`, no `webRequest`, no remote script injection.
- No telemetry, analytics or developer server. `PRIVACY.md` lists every host in the shipped code.
- A paid or non-free order on Epic aborts the claim. Paid button labels are only checked to avoid clicking them.
- The problem report scrubber removes emails, URL queries, tokens, cookies, passwords, redeem-style codes, long opaque strings and long numbers before copying.
- A captcha brings the tab to the front and waits; it is never solved by the add-on.
