# Microsoft Edge Add-ons listing

Name: LootClaimer: Free Game Claimer
Summary: Find free games and assets across nine stores. Claim eligible offers automatically and review manual giveaways.
Category: Productivity
Language: English
Privacy policy URL: <https://github.com/vivekmishra26/lootclaimer/blob/main/PRIVACY.md>
Package: use `lootclaimer-1.1.1-chrome.zip` (Chromium MV3 build).

## Description

LootClaimer checks the stores you choose for games that are free to keep right now, and can claim eligible offers in your signed-in accounts.

- Supports Epic Games Store, Steam, GOG, IndieGala, Prime Gaming (Amazon Luna), itch.io, Fab, Fanatical and Ubisoft Connect. Review GOG consent, Fanatical key requirements and Ubisoft offers directly on each store. Listing and claim flows are fixture-tested; signed-in verification is still pending.
- Automatic checks every hour, every 6 hours, every 12 hours or once a day at your preferred hour.
- List-only mode, skip rules for mature content and Steam review scores, optional notifications.
- Clear states for every card, a Codes to redeem list for Prime Gaming codes, a Health panel with a scrubbed problem report and a local activity log.
- No passwords, no API keys, no developer server. Paid buttons are never clicked; Epic orders are confirmed only when the total reads exactly free.

Unofficial. Not affiliated with any store. Automated claiming may be restricted by store terms of service. Use at your own risk.

## Single purpose

Find games that are free to keep on the selected stores and claim them into the user's already signed-in accounts.

## Remote code

No.

## Data usage

The extension does not collect or transmit user data. Settings and records stay in browser storage. Requests go only to store hosts. GitHub and Buy Me a Coffee links open only when clicked.

## Permission justifications

### API permissions

| Permission | Justification |
|---|---|
| `storage` | Saves settings, game lists, claim records, pending codes and the local activity log. |
| `tabs` | Opens and closes background claim tabs, brings a captcha tab to the front. |
| `scripting` | Registers store content scripts at runtime after the user grants that store's optional host access. |
| `alarms` | Runs the schedule, first-install wait and retries. |
| `declarativeNetRequestWithHostAccess` | Sets the Epic request language header on the granted Epic host for the free-total check. |
| `notifications` | Optional, requested only when the user enables new free game notifications. |

### Install-time host permissions

| Host pattern | Justification |
|---|---|
| `https://store.steampowered.com/*` | Steam free-to-keep listing, price and age checks, and the page's own free license form. |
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

## Assets checklist

See `store/assets/CHECKLIST.md`. Edge needs a 300x300 store logo, screenshots (for example 1280x800 or 640x480) and a small promo tile (440x280) from the maintainer's desktop captures.
