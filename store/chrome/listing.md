# Chrome Web Store listing

Name: LootClaimer: Free Game Claimer
Summary: Find free games and assets across nine stores. Claim eligible offers automatically and review manual giveaways.
Category: Productivity
Language: English
Privacy policy URL: <https://github.com/vivekmishra26/lootclaimer/blob/main/PRIVACY.md>

## Detailed description

LootClaimer checks the stores you choose for games that are free to keep right now, and can claim eligible offers in your signed-in accounts.

- Supports Epic Games Store, Steam, GOG, IndieGala, Prime Gaming (Amazon Luna), itch.io, Fab, Fanatical and Ubisoft Connect. Review GOG consent, Fanatical key requirements and Ubisoft offers directly on each store. Listing and claim flows are fixture-tested; signed-in verification is still pending.
- Automatic checks every hour, every 6 hours, every 12 hours or once a day at your preferred hour. The first run waits 30 minutes after install so you can log in.
- List-only mode if you only want to see what is free.
- Skip rules for mature content and low Steam review scores.
- Clear card states: In library, Claim, Skipped, Not available in your region.
- Codes to redeem list for Prime Gaming codes that were not redeemed automatically, with Retry, Open and Dismiss.
- Health panel with Try again and Copy problem report. The report is scrubbed before it reaches your clipboard.
- Activity log of the last 300 local events.

LootClaimer never asks for passwords or payment details. It uses the browser session you already have. It never spends money: a paid order button is never clicked, and on Epic the order is confirmed only when the total reads exactly free.

Captchas and security checks are left to you. The tab comes to the front, shows a notice, and waits up to 10 minutes.

Unofficial. Not affiliated with, endorsed by or sponsored by any store. Store names are used only to describe compatibility. Automated claiming may be restricted by a store's terms of service. Use at your own risk.

## Single purpose

Find games that are free to keep on the selected stores and claim them into the user's already signed-in accounts.

## Remote code

No. The extension loads no remote scripts, no remote styles and no remote configuration. All logic ships inside the package.

## Data usage

The extension does not collect or transmit user data to the developer. There is no analytics, no advertising, no tracking and no developer server. Settings, game lists, claim records, pending codes and the activity log stay in browser storage on the device. Requests go only to the store hosts below. The optional problem report is copied to the clipboard by the user; it reaches GitHub only if the user submits the issue form. The GitHub and Buy Me a Coffee links open third-party sites only when clicked.

## Permission justifications

### API permissions

| Permission | Justification |
|---|---|
| `storage` | Stores user settings, game lists, claim records, pending codes and the local activity log in `storage.local`. |
| `tabs` | Opens claim and redeem pages in background tabs, closes them when finished, brings a tab to the front for a captcha, and checks tab status during waits. |
| `scripting` | Registers store content scripts at runtime only after the user grants that store's optional host access. |
| `alarms` | Runs the user's automatic check schedule, the first-install wait, offline retries and the Prime fallback. |
| `declarativeNetRequestWithHostAccess` | Sets the `Accept-Language` header on the granted Epic store host so the free-total check reads an English order total. It applies only to hosts the user granted. |
| `notifications` | Optional permission requested only when the user turns on new free game notifications. |

### Install-time host permissions

| Host pattern | Justification |
|---|---|
| `https://store.steampowered.com/*` | Loads the Steam free-to-keep listing, reads price and age blocks, and submits the page's own free license form for a free game. Steam is the only manifest content script. |
| `https://store-site-backend-static-ipv4.ak.epicgames.com/*` | Public Epic Games Store promotions API for current and upcoming free games. |

### Optional host permissions

These are requested only when the user turns on the matching store in Settings. If the user declines, the store stays off.

| Host pattern | Justification |
|---|---|
| `https://store.epicgames.com/*` | Opens the Epic product page and walks its checkout for a free game. |
| `https://api.steampowered.com/*` | Reads the Steam review score for the optional review-threshold skip rule. |
| `https://www.gog.com/*` | Reads the GOG giveaway section, leaves giveaway consent to you and redeems Prime codes for GOG. |
| `https://freebies.indiegala.com/*` | Reads the IndieGala freebies listing. |
| `https://www.indiegala.com/*` | Opens the product page and adds a freebie to the library; checks login. |
| `https://luna.amazon.com/*` | Prime Gaming (Amazon Luna) claims page and claims request. |
| `https://gaming.amazon.com/*` | Prime Gaming offer pages. |
| `https://www.amazon.com/*` | Amazon sign-in session checks used by the Prime claims flow. |
| `https://account.microsoft.com/*` | Redeems a Prime code on Microsoft Store. |
| `https://www.microsoft.com/*` | Redeems a Prime code on Microsoft Store. |
| `https://promo.legacygames.com/*` | Redeems a Prime code on Legacy Games. |
| `https://legacygames.com/*` | Redeems a Prime code on Legacy Games. |
| `https://www.fanatical.com/*` | Optional. Detects eligible key giveaways in an open English Fanatical tab. |
| `https://store.ubisoft.com/*` | Optional. Reads the US Free Offers catalog for free-to-keep offers. |
| `https://www.fab.com/*` | Optional. Lists free assets, checks sign-in and adds eligible free assets. Users choose licenses on Fab. |
| `https://itch.io/*` | Reads the itch.io free games page and opens the game page. |
| `https://*.itch.io/*` | Opens game pages hosted on itch.io subdomains and clicks Download or claim. |

Regional Luna hosts (for example `https://luna.amazon.co.uk/*`) are added at runtime only after Luna redirects the user there; the user must grant the regional host by turning the store on again.

## Screenshots and assets

Required by Chrome Web Store: 128x128 icon (included in the package), at least one screenshot of 1280x800 or 640x400, and a 440x280 small promo tile. See `store/assets/CHECKLIST.md` for what exists and what the maintainer must produce with `npm run screenshots`.

## Review notes

- No account or test credentials are provided. Signed-out behavior: every store starts off; the popup shows "Not checked yet" until the user enables a store and allows its host, then "Sign in needed" with a Log in link if the store session is missing.
- Claims run only after the user enables a store and presses Claim now or a scheduled run is due.
- To verify without a store account: enable a store, press Claim now, and observe that the listing is fetched and the Health panel shows the sign-in state.
- Permissions stay unchanged from version 1.0.0; 1.1.0 and 1.1.1 add only `homepage_url`, icons and popup links.
