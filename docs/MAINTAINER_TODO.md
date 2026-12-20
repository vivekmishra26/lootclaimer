# Maintainer checklist

A prioritized checklist of what the maintainer still has to do. The extension code, docs, release script and store kit are ready. The items below need a real account, a real browser or the GitHub web UI.

Status at hand-off: the repository, tag `v1.1.1` and release zips are built and tested locally. The GitHub repository `vivekmishra26/lootclaimer` does not exist yet, and the build environment has no GitHub credentials, so nothing has been pushed.

## Priority 1: do these first

1. [ ] **Visual check of the popup in Chrome and Firefox.** A headless DOM render test covers four popup states and an axe scan finds no serious or critical issues, but no human has looked at the popup in a real browser. Follow the steps in "Visual check of the popup (manual)" below and record the result in `docs/MANUAL_QA.md`.
2. [ ] **Signed-in QA per store.** Follow `docs/MANUAL_QA.md` on Chrome and Firefox for Epic Games Store, Steam, GOG, IndieGala, Prime Gaming and itch.io. Record each result there. Change `docs/STATUS.md` from "Awaiting signed-in verification" to "Signed-in tested" only after you really did the run.
3. [ ] **Create the empty repository and push.** Follow `docs/PUBLISH_GUIDE.md`: create an empty public repository `vivekmishra26/lootclaimer`, set your commit name and email (optionally run `scripts/set-author.sh` first), push `main` and the tag `v1.1.1`.
4. [ ] **Run `npm run post-push`.** Read the output with `docs/POST_PUSH_CHECKS.md`. Fix every `FAIL` line; `WARN` lines are optional steps.
5. [ ] **Finish the Buy Me a Coffee setup and test the link.** Open <https://buymeacoffee.com/vivek.mishra> while signed in. Finish the creator profile, add a payout method, publish the page. Open the link in a private window and confirm it loads. If it does not work yet, set `SUPPORT.enabled` to `false` in `config/links.ts`, rebuild, and release a new patch version.
6. [ ] **Finish the repository settings.** Enable GitHub Pages (source: GitHub Actions), create the labels from `.github/labels.yml`, upload `assets/brand/social-preview.png` as the social preview, enable private vulnerability reporting and Dependabot alerts, and add the description, website and topics.
7. [ ] **Submit to the stores.** Use the zips attached to the GitHub Release (not local zips) and the listings in `store/`. Follow `store/SUBMISSION_STEPS.md`.

## Visual check of the popup (manual)

Do this once on Chrome and once on Firefox:

1. Build: `npm run build` and `npm run build:firefox`.
2. Chrome: open `chrome://extensions`, turn on Developer mode, press **Load unpacked**, choose `dist/chrome-mv3`. Firefox: open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on**, choose `dist/firefox-mv2/manifest.json`.
3. Pin the extension and open the popup from the toolbar.
4. Switch tabs: Games, Settings, Activity. Confirm each tab shows its content and no layout overflows.
5. Settings: turn one store on, confirm the browser asks only for that store's hosts, and confirm the About section shows the version, license and five links.
6. Toggle the operating system or browser dark mode. Confirm both light and dark themes are readable.
7. Click every footer link (Buy Me a Coffee, GitHub, Report a problem, Star on GitHub). Confirm each opens the correct page in a new tab.
8. Narrow the window to about 320 px (or use Firefox for Android). Confirm no horizontal scrolling and that all buttons remain usable.
9. Open Health, confirm the dialog fits the popup, and close it with the close button and by clicking the backdrop.
10. Record the result in `docs/MANUAL_QA.md`.

## Priority 2: release and landing page follow-up

- [ ] **Check the first release workflow run** for tag `v1.1.1`. Confirm the three zips and `SHA256SUMS.txt` are attached.
- [ ] **Enable GitHub Pages** with source "GitHub Actions" so `site/` is served at <https://vivekmishra26.github.io/lootclaimer/>.
- [ ] **Sync labels.** Create the labels listed in `.github/labels.yml` with the commands in `docs/PUBLISH_GUIDE.md`.
- [ ] **Upload the social preview.** Repository Settings -> General -> Social preview: upload `assets/brand/social-preview.png`.
- [ ] **Test the live links.** Open the GitHub repository, issues, releases, privacy policy, changelog and Buy Me a Coffee pages from the popup footer.
- [ ] **Run the canary workflow once** with **Run workflow** to confirm it works from GitHub runners.
- [ ] **Update `site/stores.json`** with the live listing URLs once the store pages are published. The landing page buttons switch from "Coming soon" automatically.
- [ ] **Capture screenshots.** On a desktop with Playwright browsers installed, run `npm ci` then `npm run screenshots`. It writes `docs/screens/popup-*.png`. Review them, then commit them. Until then the README shows "Screenshots coming soon".

## Priority 3: after launch

- [ ] Produce the store promo tiles that are still missing (see `store/assets/CHECKLIST.md`): Chrome small promo 440x280, Edge store logo 300x300, Edge small promo, store screenshots at 1280x800.
- [ ] Review the canary workflow failures. A failure should open one issue labeled `store-changed`; fix the named adapter.
- [ ] Keep `docs/MANUAL_QA.md` current after every signed-in test and every store page change.
- [ ] Re-check the Firefox Android layout when you have an Android device with Firefox 120 or newer.
