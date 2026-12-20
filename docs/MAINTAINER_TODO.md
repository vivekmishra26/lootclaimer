# Maintainer checklist

A prioritized checklist of what the maintainer still has to do. The extension code and docs are ready; the items below need a real account, a real browser or a web UI.

## Priority 1: do these first

- [ ] **Finish the Buy Me a Coffee setup and test the link.** Open <https://buymeacoffee.com/vivek.mishra> while signed in. Finish the creator profile, add a payout method, publish the page. Open the link in a private window and confirm it loads. If it does not work yet, set `SUPPORT.enabled` to `false` in `config/links.ts` and rebuild.
- [ ] **Run signed-in QA.** Follow `docs/MANUAL_QA.md` on Chrome and Firefox. Record each result there. Change `docs/STATUS.md` from "Awaiting signed-in verification" to "Signed-in tested" only after you really did it.
- [ ] **Publish the repository.** Follow `docs/PUBLISH_GUIDE.md`: create `vivekmishra26/lootclaimer`, push `main` and tag `v1.1.0`, enable Pages, private vulnerability reporting, Discussions (optional) and the social preview image.

## Priority 2: browser and release work

- [ ] **Capture screenshots.** On a desktop with Playwright browsers installed, run `npm ci` then `npm run screenshots`. It builds the extension and writes `docs/screens/popup-*.png`. Review them, then commit them. Until then the README shows "Screenshots coming soon".
- [ ] **Enable GitHub Pages** with source "GitHub Actions" so `site/` is served at <https://vivekmishra26.github.io/lootclaimer/>.
- [ ] **Sync labels.** Create the labels listed in `.github/labels.yml` (`problem-report`, `store-changed`, `store:epic`, `store:steam`, `store:gog`, `store:indiegala`, `store:prime`, `store:itch`, `good first issue`, `help wanted`) with `gh label create` or the web UI.
- [ ] **Upload the social preview.** Repository Settings -> General -> Social preview: upload `assets/brand/social-preview.png`.
- [ ] **Check the first release workflow run** on tag `v1.1.0`. Confirm the three zips and `SHA256SUMS.txt` are attached.
- [ ] **Update the itch.io row in store listings** once the store pages are published: set URLs in `site/stores.json` and update the README "Coming soon" note.

## Priority 3: after launch

- [ ] Produce store promo tiles that are still missing (see `store/assets/CHECKLIST.md`).
- [ ] Submit to Chrome Web Store, Firefox Add-ons (AMO) and Microsoft Edge Add-ons using `store/SUBMISSION_STEPS.md`.
- [ ] Review the canary workflow failures. A failure should open one issue labeled `store-changed`; fix the named adapter.
- [ ] Keep `docs/MANUAL_QA.md` current after every signed-in test and every store page change.
