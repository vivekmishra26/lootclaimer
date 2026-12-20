# Permissions

LootClaimer asks for the smallest set of permissions it can. Only two store hosts are install-time. Every other store host is optional and requested when you turn that store on.

## API permissions

| Permission | Why it is needed | When requested | What breaks without it |
|---|---|---|---|
| `storage` | Saves settings, game lists, claim records, pending codes and the local activity log in `browser.storage.local`. | Install time | Nothing works; the popup has nowhere to keep state. |
| `tabs` | Opens claim and redeem tabs in the background, closes them when done, cares the tab to the front for a captcha, and keeps the worker alive while waiting. | Install time | No automatic claims. List-only mode still works. |
| `scripting` | Registers and unregisters store content scripts at runtime after you grant that store's host access. | Install time | No store page script can be injected; no claims. |
| `alarms` | Schedules automatic checks, the first-install 30-minute wait, offline retries and the daily Prime fallback. | Install time | No scheduled runs; only manual "Claim now" works. |
| `declarativeNetRequestWithHostAccess` | Lets the Epic content script set the `Accept-Language` request header for store.epicgames.com so prices and totals show in English for the free-total check. Applies only to hosts you granted. | Install time | Epic price check may fail on non-English pages; other stores are unaffected. |
| `notifications` | Shows a browser notification when a new free game appears. | Optional, asked only when you turn on "Notify me about new free games" | No notifications; everything else works. |

## Install-time host permissions

| Host | Why it is needed | What breaks without it |
|---|---|---|
| `https://store.steampowered.com/*` | Loads the Steam free-to-keep listing, reads the page's price and age blocks, and submits the page's own `/freelicense/` form from the Steam content script. | Steam can be listed only from the public API host, and cannot be claimed. The Steam content script is the only manifest content script. |
| `https://store-site-backend-static-ipv4.ak.epicgames.com/*` | Public Epic Games Store promotions API for current and upcoming free games. | Epic cannot be listed at all. |

## Optional host groups

Every group below is in `optional_host_permissions` (Chrome MV3) or `optional_permissions` (Firefox MV2). The browser asks when you turn the matching store on. If you deny, the store stays off.

| Group | Origins | Used for |
|---|---|---|
| Epic store page | `https://store.epicgames.com/*` | Product page and checkout walk |
| Steam API | `https://api.steampowered.com/*` | Review score for the Steam review-threshold skip rule |
| GOG | `https://www.gog.com/*` | Giveaway state, giveaway claim page, code redemption |
| IndieGala | `https://freebies.indiegala.com/*`, `https://www.indiegala.com/*` | Freebies listing, add-to-library request, login check |
| Prime Gaming | `https://luna.amazon.com/*`, `https://gaming.amazon.com/*`, `https://www.amazon.com/*`, plus regional Luna hosts (`LUNA_REGIONAL_HOSTS`) | Claims GraphQL, claims page, code reveal |
| Microsoft Store | `https://account.microsoft.com/*`, `https://www.microsoft.com/*` | Redeem a Prime code on Microsoft Store |
| Legacy Games | `https://promo.legacygames.com/*`, `https://legacygames.com/*` | Redeem a Prime code on Legacy Games |
| itch.io | `https://itch.io/*`, `https://*.itch.io/*` | Free games listing and the game page "Download or claim" button |

## What LootClaimer never asks for

- No `cookies` permission. It never reads cookie stores.
- No `<all_urls>` and no broad web access.
- No `webRequest`, `history`, `bookmarks`, `downloads` or `management`.
- No optional permission is requested without a click in the popup.

## Link destinations (no permission needed)

The popup footer, Support card, About section and issue links open these sites in a new tab only when you click:

- `https://github.com/vivekmishra26/lootclaimer` and its pages (repository, issues, releases, security advisories)
- `https://buymeacoffee.com/vivek.mishra`

The extension never fetches these hosts. `node scripts/list-network-hosts.mjs` lists every host in the shipped code and marks the link-only ones.

## How this is enforced

- `core/manifest.ts` (`withOptionalHostAccess`) keeps `host_permissions` at the two core hosts and moves all runtime content-script matches into optional hosts.
- `tests/unit/manifestGuard.test.ts` asserts the exact API permissions and the two install-time hosts.
- `scripts/permission-diff.mjs` compares both built manifests with `release/permissions-snapshot.json`.
- `scripts/diff-manifest.mjs` compares the 1.1.0 manifests with the 1.0.0 baseline and fails on any permission change.
