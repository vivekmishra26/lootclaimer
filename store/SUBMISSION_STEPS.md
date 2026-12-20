# Store submission steps

Do the steps in order. Fees and rules can change; check the live developer console before you pay anything. Review times vary and are typically days, but can be longer.

## Before any store

1. Run signed-in QA from `docs/MANUAL_QA.md` and update `docs/STATUS.md` honestly.
2. Publish the repository and release `v1.1.1` with the three zips and `SHA256SUMS.txt` (see `docs/PUBLISH_GUIDE.md`).
3. Capture real screenshots with `npm run screenshots` and prepare the missing tiles from `store/assets/CHECKLIST.md`.
4. Confirm `PRIVACY.md` is live at <https://github.com/vivekmishra26/lootclaimer/blob/main/PRIVACY.md>.
5. Finish the Buy Me a Coffee page and test the link, or set `SUPPORT.enabled = false` in `config/links.ts` and rebuild. Do not submit with a broken donation link.

## Chrome Web Store

1. Sign in to the Chrome Web Store Developer Dashboard with the Google account you want to own the listing. A one-time developer registration fee applies (check the current amount in the dashboard).
2. Turn on 2-step verification on the account. The dashboard requires it.
3. Complete the trader or non-trader declaration. If you do not make money from the extension, declare non-trader; the Buy Me a Coffee link is a donation link, not a sale of goods. Answer the declaration truthfully for your situation.
4. Press "New item" and upload `dist/lootclaimer-1.1.1-chrome.zip`.
5. Fill the listing from `store/chrome/listing.md`: name, summary, description, category, language, icon (in package), screenshots and promo tile.
6. Fill the Privacy tab: single purpose, permission justifications (copy from the listing), remote code "No", data usage "does not collect or transmit user data", privacy policy URL.
7. Submit for review. Typically days, but varies. Answer reviewer questions from the dashboard; do not include passwords or tokens in replies.

## Firefox Add-ons (AMO)

1. Create a free account at <https://addons.mozilla.org/developers/> and turn on 2-step verification.
2. Go to the Developer Hub and press "Submit a New Add-on" -> "On this site" for signing and listing.
3. Upload `dist/lootclaimer-1.1.1-firefox.zip`. When asked for source code, upload `dist/lootclaimer-1.1.1-sources.zip` and point to `docs/BUILDING.md` inside it.
4. In the reviewer notes field, paste the content of `store/firefox/reviewer-notes.md`.
5. Check the data collection declaration: none. The manifest already declares `data_collection_permissions.required: ["none"]`.
6. Fill the listing from `store/firefox/listing.md`, add real screenshots, and choose the MIT license.
7. Submit. AMO review for a new add-on with optional permissions and runtime content scripts typically takes days; it can take longer when reviewers ask questions about the source package.
8. For a permanent Firefox install, users get the signed add-on from AMO. A self-distributed signed XPI needs a separate unlisted submission.

## Microsoft Edge Add-ons

1. Sign in to Partner Center with a Microsoft account and register as a developer (free at the time of writing; confirm in Partner Center).
2. Turn on 2-step verification for the account.
3. Complete the trader or non-trader declaration truthfully.
4. Create a new extension submission and upload `dist/lootclaimer-1.1.1-chrome.zip` (the Chromium build; rename it to a `.zip` with the version in the name if Partner Center asks).
5. Fill the listing from `store/edge/listing.md`, add the 300 x 300 logo, real screenshots and the 440 x 280 promo tile.
6. Fill the permissions and privacy fields as for Chrome: no data collection, no remote code, privacy policy URL.
7. Submit. Typically days, but varies.

## After publishing

1. Put the three live listing URLs into `site/stores.json` (`chrome`, `firefox`, `edge`). The landing page buttons switch from "Coming soon" to "Get it on ..." automatically after the Pages deploy.
2. Update the "Coming soon" notes in `README.md` and the checklist item in `docs/MAINTAINER_TODO.md`.
3. Commit and push. GitHub Pages redeploys `site/` automatically.
