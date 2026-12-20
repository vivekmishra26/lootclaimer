# Maintainer checklist

A prioritized checklist of what the maintainer still has to do. The extension code, docs, release script and store kit are ready. The items below need a real account, a real browser or the GitHub web UI.

Status at hand-off: everything in the code and docs is built and tested locally. The GitHub repository `vivekmishra26/lootclaimer` does not exist yet, and this build environment has no GitHub credentials, so nothing has been pushed.

## Priority 1: do these first

- [ ] **Finish the Buy Me a Coffee setup and test the link.** Open <https://buymeacoffee.com/vivek.mishra> while signed in. Finish the creator profile, add a payout method, publish the page. Open the link in a private window and confirm it loads. If it does not work yet, set `SUPPORT.enabled` to `false` in `config/links.ts` and rebuild.
- [ ] **Run signed-in QA.** Follow `docs/MANUAL_QA.md` on Chrome and Firefox. Record each result there. Change `docs/STATUS.md` from "Awaiting signed-in verification" to "Signed-in tested" only after you really did it.
- [ ] **Publish the repository.** Follow `docs/PUBLISH_GUIDE.md`: create `vivekmishra26/lootclaimer`, push `main` and tag `v1.1.0`, enable Pages, private vulnerability reporting, Discussions (optional) and the social preview image.

## Visual check of the popup (manual)

A headless DOM render test covers four popup states (first run, games from all six stores, run in progress, health error dialog) and an axe scan reports no serious or critical issues. A real browser visual check is still pending. Do it once on Chrome and once on Firefox:

1. Build: `npm run build` and `npm run build:firefox`.
2. Chrome: open `chrome://extensions`, turn on Developer mode, press **Load unpacked**, choose `dist/chrome-mv3`. Firefox: open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on**, choose `dist/firefox-mv2/manifest.json`.
3. Pin the extension and open the popup from the toolbar.
4. Switch tabs: Games, Settings, Activity. Confirm each tab shows its content and no layout overflows.
5. Settings: turn one store on, confirm the browser asks only for that store's hosts, and confirm the About section shows the version, license and five links.
6. Toggle the operating system or browser dark mode. Confirm both light and dark themes are readable.
7. Click every footer link (Buy Me a Coffee, GitHub, Report a problem, Star on GitHub). Confirm each opens the correct page in a new tab.
8. Narrow the window to about 320 px (or use Firefox for Android). Confirm no horizontal scrolling and that all buttons remain usable.
9. Open Health, confirm the dialog fits the popup, and close it with the close button and with Escape-free backdrop click.
10. Record the result in `docs/MANUAL_QA.md`.

## Priority 2: browser and release work

- [ ] **Capture screenshots.** On a desktop with Playwright browsers installed, run `npm ci` then `npm run screenshots`. It builds the extension and writes `docs/screens/popup-*.png`. Review them, then commit them. Until then the README shows "Screenshots coming soon".
- [ ] **Enable GitHub Pages** with source "GitHub Actions" so `site/` is served at <https://vivekmishra26.github.io/lootclaimer/>.
- [ ] **Sync labels.** Create the labels listed in `.github/labels.yml` (`problem-report`, `store-changed`, `store:epic`, `store:steam`, `store:gog`, `store:indiegala`, `store:prime`, `store:itch`, `good first issue`, `help wanted`) with the commands in `docs/PUBLISH_GUIDE.md`.
- [ ] **Upload the social preview.** Repository Settings -> General -> Social preview: upload `assets/brand/social-preview.png`.
- [ ] **Check the first release workflow run** on tag `v1.1.0`. Confirm the three zips and `SHA256SUMS.txt` are attached.
- [ ] **Test the live links.** Open the GitHub repository, issues, releases, privacy policy, changelog and Buy Me a Coffee pages from the popup footer.
- [ ] **Update `site/stores.json`** with the live listing URLs once the store pages are published. The landing page buttons switch from "Coming soon" automatically.

## Priority 3: after launch

- [ ] Produce the store promo tiles that are still missing (see `store/assets/CHECKLIST.md`): Chrome small promo 440x280, Edge store logo 300x300, Edge small promo, store screenshots at 1280x800.
- [ ] Submit to Chrome Web Store, Firefox Add-ons (AMO) and Microsoft Edge Add-ons using `store/SUBMISSION_STEPS.md`.
- [ ] Review the canary workflow failures. A failure should open one issue labeled `store-changed`; fix the named adapter.
- [ ] Keep `docs/MANUAL_QA.md` current after every signed-in test and every store page change.
- [ ] Re-check the Firefox Android layout when you have an Android device with Firefox 120 or newer.
