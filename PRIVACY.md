# Privacy policy

LootClaimer runs entirely in your browser. This page explains what it stores, where network requests go, and what happens when you use its links.

## Data stored in your browser

LootClaimer keeps these records in `browser.storage.local` on your device:

- Settings: enabled stores, schedule, list-only mode, skip rules, notification preference and per-store extras.
- Game lists and the record of claimed games, claim attempts, region-unavailable games and the login state you last saw per store.
- Health records, the last run summary and the activity log (last 300 lines).
- Pending redemption titles, notes and codes shown in the "Codes to redeem" list.
- The optional support card state (last shown time, snooze time, dismissed flag) and small install facts (install time, version, first-run welcome flag).

This data stays on your device. It is not sent to the developer. Uninstalling the extension removes it.

## What LootClaimer never handles

- No passwords or passkeys.
- No cookies, session tokens or API keys.
- No payment or card data.
- No analytics, advertising, fingerprinting or usage counters.
- No remote code, no update scripts fetched at runtime.

## Network requests

LootClaimer makes requests only to the stores you turn on: to their public listing endpoints and to the pages it opens in a browser tab to claim or redeem an item for you. Those requests use the browser session you already have with each store. The exact list of hosts is in the appendix below and in `docs/PERMISSIONS.md`.

The extension does not call any developer-operated server. There is no backend.

## Problem reports and GitHub

- "Copy problem report" builds a text in memory and puts it on your clipboard. It removes emails, URL queries and hashes, cookies, tokens, passwords, redeem-style codes, long opaque strings and long numbers before copying. No pending code is included.
- "Report a problem" opens a GitHub issue form in a new tab. The scrubbed report is in the link only if it fits a safe URL length; otherwise the link says to paste the copied report. Nothing is sent to GitHub until you press the submit button on GitHub.
- The issue, repository and GitHub profile links open GitHub and are governed by GitHub's privacy statement.

## Support links

The "Support on Buy Me a Coffee" link, the support card and the Buy Me a Coffee badge open <https://buymeacoffee.com/vivek.mishra> in a new tab. That site is run by a third party and is governed by its own privacy policy. LootClaimer sends nothing to it. You can hide every donation element by setting `SUPPORT.enabled` to `false` in `config/links.ts` and rebuilding.

## Permissions

The extension uses `storage`, `tabs`, `scripting`, `alarms`, `declarativeNetRequestWithHostAccess`, optional `notifications`, two install-time store hosts (Steam store and the public Epic promotions API) and optional host access for each store you turn on. `docs/PERMISSIONS.md` explains each one.

## Children

LootClaimer is a general-purpose browser tool for store accounts. It does not knowingly collect data from anyone, including children.

## Changes

Changes to this policy appear in this file and in the changelog. The link in the Chrome Web Store, Firefox Add-ons and Edge listings points to this file on the main branch.

## Contact

Open an issue at <https://github.com/vivekmishra26/lootclaimer/issues> for privacy questions. Do not include personal data in a public issue.

## Appendix: network hosts in the shipped code

The table below is generated from the shipped source by `node scripts/list-network-hosts.mjs`. Every host must be covered by the manifest permissions.

<!-- HOSTS:START -->
| Host | Source files | Covered by manifest |
|---|---|---|
| `account.microsoft.com` | `adapters/primegaming/api.ts`, `core/accessGroups.ts`, `entrypoints/microsoft.content.ts` | Yes |
| `api.steampowered.com` | `core/accessGroups.ts` | Yes |
| `buymeacoffee.com` | `config/links.ts` | Link only (opened on click, never requested) |
| `freebies.indiegala.com` | `adapters/indiegala/claim.content.ts`, `adapters/indiegala/index.ts`, `adapters/indiegala/list.ts`, `core/accessGroups.ts`, `entrypoints/indiegala.content.ts` | Yes |
| `gaming.amazon.com` | `adapters/primegaming/index.ts`, `core/accessGroups.ts`, `entrypoints/primegaming.content.ts` | Yes |
| `github.com` | `config/links.ts` | Link only (opened on click, never requested) |
| `itch.io` | `adapters/itch/index.ts`, `adapters/itch/list.ts`, `core/accessGroups.ts`, `entrypoints/itch.content.ts` | Yes |
| `legacygames.com` | `core/accessGroups.ts`, `entrypoints/legacygames.content.ts` | Yes |
| `luna.amazon.com` | `adapters/primegaming/index.ts`, `core/accessGroups.ts`, `entrypoints/primegaming.content.ts` | Yes |
| `promo.legacygames.com` | `adapters/primegaming/api.ts`, `core/accessGroups.ts`, `entrypoints/legacygames.content.ts` | Yes |
| `store-site-backend-static-ipv4.ak.epicgames.com` | `adapters/epic/list.ts`, `core/accessGroups.ts` | Yes |
| `store.epicgames.com` | `adapters/epic/list.ts`, `adapters/epic/metadata.ts`, `core/accessGroups.ts`, `entrypoints/epic.content.ts` | Yes |
| `store.steampowered.com` | `adapters/steam/freeLicense.ts`, `adapters/steam/index.ts`, `adapters/steam/list.ts`, `core/accessGroups.ts`, `entrypoints/steam.content.ts` | Yes |
| `www.amazon.com` | `core/accessGroups.ts` | Yes |
| `www.gog.com` | `adapters/gog/giveaway.ts`, `adapters/gog/index.ts`, `adapters/gog/redeem.ts`, `adapters/primegaming/api.ts`, `core/accessGroups.ts`, `entrypoints/gog.content.ts` | Yes |
| `www.indiegala.com` | `adapters/indiegala/index.ts`, `core/accessGroups.ts` | Yes |
| `www.microsoft.com` | `core/accessGroups.ts`, `entrypoints/microsoft.content.ts` | Yes |
<!-- HOSTS:END -->
