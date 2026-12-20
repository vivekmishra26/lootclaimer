# Store listing drafts

## Short description (max 132 characters)

Claim free games from Epic, Steam, GOG, IndieGala, Prime Gaming and itch.io. Stay signed in. No passwords needed.

## Long description

LootClaimer checks the stores you choose for games that are free to keep right now, and claims them into your own signed-in accounts.

- Supports Epic Games Store, Steam, GOG, IndieGala, Prime Gaming (Amazon Luna) and itch.io. Listing and claim flows are fixture-tested; signed-in verification is still pending.
- Automatic checks every hour, every 6 hours, every 12 hours or once a day.
- List-only mode if you only want to see what is free.
- Skip rules for mature content and low Steam review scores.
- Clear states for every game: in library, claim, skipped, region-blocked.
- Health panel with a one-click problem report. No data leaves your browser.
- Captchas and security checks are left to you. The tab comes to the front and waits.

LootClaimer never asks for passwords or payment details. It uses the session you already have in your browser. It never spends money: a paid order button is never clicked.

Unofficial. Not affiliated with any store. Automated claiming may be restricted by a store's terms of service. Use at your own risk.

## Permission justification (for reviewers)

- `storage`: saves settings and local records.
- `tabs`: opens background claim tabs and closes them; brings a tab to the front for a captcha.
- `scripting`: registers store content scripts after the user grants that store's host access.
- `alarms`: schedules automatic checks.
- `notifications` (optional): new free game alerts.
- Install-time hosts: Steam store (listing and the page form that adds a free license) and Epic's public free games promotions API. All other store hosts are optional and requested only when the user enables that store.

## Single purpose

Find games that are free to keep on the selected stores and claim them into the user's already signed-in accounts.
