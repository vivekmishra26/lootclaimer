# Publish guide

This guide publishes the repository, the landing page and the first release. The GitHub account is `vivekmishra26` and the repository name is `lootclaimer`. The GitHub user exists; the repository has not been created yet.

Create the repository **empty**: no README, no `.gitignore`, no license, no template. All of that is already in this history.

## 1. Create the empty repository on GitHub

1. Sign in as `vivekmishra26` at <https://github.com>.
2. Open <https://github.com/new>.
3. Owner: `vivekmishra26`, Repository name: `lootclaimer`, Visibility: **Public**.
4. Do **not** tick "Add a README file", "Add .gitignore" or "Choose a license".
5. Press **Create repository**.

The GitHub CLI (`gh`) is optional. If you have it, you can create the repository and push in one step:

```bash
gh repo create vivekmishra26/lootclaimer --public --source=. --remote=origin \
  --description "Never miss a free game again. Auto-claim free games on Epic, Steam, GOG, IndieGala, Prime Gaming and itch.io from your own logged-in browser." \
  --homepage "https://vivekmishra26.github.io/lootclaimer/"
```

## 2. Exact push sequence

Run this from the project folder on the machine that holds the full git history:

```bash
cd /workspace/chats/f6d762119e250dcffba3fbd2
git config user.name  "<your name>"
git config user.email "<ID>+vivekmishra26@users.noreply.github.com"   # optional privacy
git remote add origin https://github.com/vivekmishra26/lootclaimer.git
git branch -M main
git push -u origin main
git push origin v1.1.1          # triggers release.yml
```

Replace `<your name>` with your name and `<ID>` with the numeric user id from GitHub Settings -> Emails (the address looks like `123456+vivekmishra26@users.noreply.github.com`). Using the no-reply address avoids exposing a personal email in the commit log.

If `origin` already exists, use `git remote set-url origin https://github.com/vivekmishra26/lootclaimer.git` instead of `git remote add`.

### Authentication options

Pick one when git asks for credentials:

1. **Browser login with Git Credential Manager** (recommended on Windows, macOS and Git for Windows): `git push` opens a browser window, you sign in as `vivekmishra26`, and the credential is stored by the credential manager.
2. **Personal access token over HTTPS**: create a fine-scoped token at GitHub Settings -> Developer settings -> Personal access tokens -> Fine-grained tokens, limited to the `lootclaimer` repository with **Contents: Read and write** (and **Workflows: Read and write** only if you later edit `.github/workflows`). When git asks for the password, paste the token. Do not save it in a file or commit it.
3. **SSH**: add an SSH key to your GitHub account, then use `git remote add origin git@github.com:vivekmishra26/lootclaimer.git` instead of the HTTPS URL.

### Commit identity

The commits in this workspace use the placeholder identity `Freebuff <buffly@freebuff.local>` (two early commits use `Freebuff <cloud@freebuff.local>`). To rewrite all commits to your name and email before the first push, run once:

```bash
NEW_NAME="Your Name" NEW_EMAIL="123456+vivekmishra26@users.noreply.github.com" scripts/set-author.sh
```

The script rewrites every commit from the root, moves the local tag `v1.1.1` to the rewritten commit and prints the result. Never run it after the repository is public and cloned, because it replaces every commit hash.

### Tags

The local tag `v1.1.1` is annotated and points at the final commit. Tags that were never pushed may be moved; tags that were pushed must never be moved or deleted. If you rewrite history with `scripts/set-author.sh`, check that `git tag -n` still shows `v1.1.1` on the new HEAD before pushing.

## 3. Repository settings

Do these in the repository web UI after the first push:

1. **Settings -> General -> Description and topics**: paste the description and add topics: `browser-extension`, `chrome-extension`, `firefox-extension`, `free-games`, `epic-games`, `steam`, `gog`, `indiegala`, `prime-gaming`, `itch-io`, `wxt`, `react`, `typescript`. Set the website to <https://vivekmishra26.github.io/lootclaimer/>.
2. **Settings -> General -> Social preview**: upload `assets/brand/social-preview.png`.
3. **Settings -> General -> Features -> Discussions** (optional): enable it. `ISSUE_TEMPLATE/config.yml` links to Discussions.
4. **Settings -> Pages**: Build and deployment source = **GitHub Actions**. The first `pages` workflow run deploys `site/` to <https://vivekmishra26.github.io/lootclaimer/>.
5. **Settings -> Security**: enable **Private vulnerability reporting** and **Dependabot alerts**. CodeQL runs from `.github/workflows/codeql.yml` (enable code scanning if GitHub asks).
6. **Settings -> Branches -> Branch protection** (optional): protect `main`, require the `checks` workflow to pass, and block force pushes.
7. **Actions**: confirm Actions are allowed for the repository.

## 4. Create labels

The canary workflow opens issues with the label `store-changed`; that label must exist. Create the labels from `.github/labels.yml` with `gh`:

```bash
gh label create problem-report --color d93f0b --description "A problem report from the extension health dialog"
gh label create store-changed --color fbca04 --description "A store page or API changed and a parser needs an update"
gh label create "store:epic" --color 1d76db --description "Epic Games Store adapter"
gh label create "store:steam" --color 1d76db --description "Steam adapter"
gh label create "store:gog" --color 1d76db --description "GOG adapter"
gh label create "store:indiegala" --color 1d76db --description "Indiegala adapter"
gh label create "store:prime" --color 1d76db --description "Prime Gaming adapter"
gh label create "store:itch" --color 1d76db --description "itch.io adapter"
gh label create "good first issue" --color 7057ff --description "Good for a first contribution"
gh label create "help wanted" --color 008672 --description "Extra help welcome"
gh label create enhancement --color a2eeef --description "New feature or request"
```

Without `gh`, create the same labels under Issues -> Labels -> New label.

## 5. Release

Pushing the tag `v1.1.1` starts `.github/workflows/release.yml`. It runs `npm run release`, extracts the release notes from `CHANGELOG.md` and creates the GitHub Release with:

- `lootclaimer-1.1.1-chrome.zip`
- `lootclaimer-1.1.1-firefox.zip`
- `lootclaimer-1.1.1-sources.zip`
- `SHA256SUMS.txt`

Watch it with `gh run watch` or the Actions tab. The workflow permission is `contents: write` only.

The workflow is the normal way to publish. If you must create the release by hand, run from a clean checkout of the tag:

```bash
node scripts/extract-release-notes.mjs v1.1.1 > release-notes.md
gh release create v1.1.1 dist/lootclaimer-1.1.1-chrome.zip dist/lootclaimer-1.1.1-firefox.zip dist/lootclaimer-1.1.1-sources.zip dist/SHA256SUMS.txt \
  --title "LootClaimer 1.1.1" --notes-file release-notes.md --verify-tag
```

## 6. After the first push

- Run `npm run post-push` and read `docs/POST_PUSH_CHECKS.md` for any failure.
- Confirm the `checks` workflow passed on `main`.
- Confirm the `pages` workflow deployed and open <https://vivekmishra26.github.io/lootclaimer/>.
- Run the `live canary` workflow once with **Run workflow** to confirm it works from GitHub runners.
- Check that the README badges resolve (checks, license, latest release).
- Finish the Buy Me a Coffee page and open <https://buymeacoffee.com/vivek.mishra> in a private window. If it is not live, set `SUPPORT.enabled = false` in `config/links.ts`, rebuild and release a new patch version.

## 7. Store uploads: use the GitHub Release files

For every store submission (Chrome Web Store, Firefox Add-ons, Microsoft Edge Add-ons), upload the zip **attached to the GitHub Release**, not a local zip from `dist/`. The release assets and the SHA256 lines in the public `SHA256SUMS.txt` then match what was built from the public tag. `scripts/release.mjs` produces deterministic extension zips, so a rebuild from the same tag gives the same bytes.

Add the live listing URLs to `site/stores.json` only after a store approves the extension (see `store/SUBMISSION_STEPS.md`).
