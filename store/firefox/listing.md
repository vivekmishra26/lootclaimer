# Firefox Add-ons (AMO) listing

Name: LootClaimer: Free Game Claimer
Summary: Find free games and assets across nine stores. Claim eligible offers automatically and review manual giveaways.
Category: Other
Privacy policy URL: <https://github.com/vivekmishra26/lootclaimer/blob/main/PRIVACY.md>
License: MIT

## Description

LootClaimer checks the stores you choose for games that are free to keep right now, and can claim eligible offers in your signed-in accounts.

- Stores: Epic Games Store, Steam, GOG, IndieGala, Prime Gaming (Amazon Luna), itch.io, Fab, Fanatical and Ubisoft Connect. Review GOG consent, Fanatical key requirements and Ubisoft offers directly on each store.
- Automatic checks every hour, every 6 hours, every 12 hours or once a day at your preferred hour. The first automatic run waits 30 minutes after install.
- List-only mode, skip rules (mature content, Steam review threshold), optional new-game notifications.
- Clear card states: In library, Claim, Skipped, Not available in your region.
- Codes to redeem list for Prime Gaming codes with Retry, Open and Dismiss.
- Health panel with Try again, Copy problem report (scrubbed) and Report a problem.
- Local activity log. No account, no API key, no developer server.

LootClaimer never asks for passwords, cookies, tokens or card data. It uses your existing browser session. It never spends money: paid buttons are never clicked, and Epic orders are confirmed only when the total reads exactly free. Captchas are left to you; the tab comes to the front and waits.

Unofficial. Not affiliated with any store. Automated claiming may be restricted by store terms of service. Use at your own risk.

## Add-on permissions

Firefox MV2 keeps host permissions in two lists: install-time hosts in `permissions` and optional hosts in `optional_permissions`. Both contain the same set as the Chrome build.

### API permissions

| Permission | Justification |
|---|---|
| `storage` | Saves settings, game lists, claim records, pending codes and the local activity log on the device. |
| `tabs` | Opens claim tabs in the background, closes them when done, cares the tab to the front for a captcha and checks tab status while waiting. |
| `scripting` | Registers store content scripts at runtime after the user grants that store's optional host access. |
| `alarms` | Runs scheduled checks, the first-install wait and retries. |
| `declarativeNetRequestWithHostAccess` | Sets the `Accept-Language` header on the granted Epic host for the free-total check. |
| `notifications` | Optional, requested only when the user enables new free game notifications. |

### Install-time host permissions

| Host pattern | Justification |
|---|---|
| `https://store.steampowered.com/*` | Steam free-to-keep listing, price and age checks, and the page's own free license form. Steam is the only manifest content script. |
| `https://store-site-backend-static-ipv4.ak.epicgames.com/*` | Public Epic Games Store promotions API for free games. |

### Optional host permissions

| Host pattern | Justification |
|---|---|
| `https://store.epicgames.com/*` | Epic product page and checkout walk for a free game. |
| `https://api.steampowered.com/*` | Steam review score for the optional review-threshold skip rule. |
| `https://www.gog.com/*` | GOG giveaway section, giveaway claim page and code redemption. |
| `https://freebies.indiegala.com/*` | IndieGala freebies listing. |
| `https://www.indiegala.com/*` | IndieGala product page add-to-library request and login check. |
| `https://luna.amazon.com/*` | Prime Gaming (Amazon Luna) claims page and claims request. |
| `https://gaming.amazon.com/*` | Prime Gaming offer pages. |
| `https://www.amazon.com/*` | Amazon session checks used by the Prime claims flow. |
| `https://account.microsoft.com/*` | Prime code redemption on Microsoft Store. |
| `https://www.microsoft.com/*` | Prime code redemption on Microsoft Store. |
| `https://promo.legacygames.com/*` | Prime code redemption on Legacy Games. |
| `https://legacygames.com/*` | Prime code redemption on Legacy Games. |
| `https://www.fanatical.com/*` | Optional. Detects eligible key giveaways in an open English Fanatical tab. |
| `https://store.ubisoft.com/*` | Optional. Reads the US Free Offers catalog for free-to-keep offers. |
| `https://www.fab.com/*` | Optional. Lists free assets, checks sign-in and adds eligible free assets. Users choose licenses on Fab. |
| `https://itch.io/*` | itch.io free games page and game page. |
| `https://*.itch.io/*` | itch.io game pages on subdomains. |

## Data collection

None. The add-on does not collect or transmit user data. Data stays in browser storage. Requests go only to the store hosts listed above. The GitHub and Buy Me a Coffee links open only when clicked.

## Notes for reviewers

See `store/firefox/reviewer-notes.md` in the repository for build steps, content script behavior, runtime content-script registration and signed-out test steps.
