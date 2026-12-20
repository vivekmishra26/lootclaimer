# Publish guide

This guide publishes the repository, the landing page and the first release. It assumes the GitHub CLI (`gh`) is installed and logged in on your computer (`gh auth login`). If `gh` is not installed, use the manual steps at the end.

The GitHub account is `vivekmishra26` and the repository name is `lootclaimer`. The GitHub user exists; the repository has not been created yet.

## 1. Push the code

Run from the project folder on your computer (the folder with `package.json` and the full git history):

```bash
gh repo create vivekmishra26/lootclaimer --public --source=. --remote=origin \
  --description "Never miss a free game again. Auto-claim free games on Epic, Steam, GOG, IndieGala, Prime Gaming and itch.io from your own logged-in browser." \
  --homepage "https://vivekmishra26.github.io/lootclaimer/"
git push -u origin main
git push origin v1.1.0
```

The local branch may be named `freebuff/f6d762119e250dcffba3fbd2` in the build workspace. If `main` does not exist yet, push the current branch to main instead:

```bash
git push -u origin HEAD:main
git push origin v1.1.0
```

## 2. Repository topics and settings

```bash
gh repo edit --add-topic browser-extension,chrome-extension,firefox-extension,free-games,epic-games,steam,gog,indiegala,prime-gaming,itch-io,wxt,react,typescript
```

Then in the repository web UI:

1. **Settings -> Pages**: Build and deployment source = **GitHub Actions**. The first `pages` workflow run deploys `site/` to <https://vivekmishra26.github.io/lootclaimer/>.
2. **Settings -> Security**: enable **Private vulnerability reporting** and **Dependabot alerts**. CodeQL runs from `.github/workflows/codeql.yml` (enable code scanning if GitHub asks).
3. **Settings -> General -> Social preview**: upload `assets/brand/social-preview.png`.
4. **Settings -> Features -> Discussions** (optional): enable it. `ISSUE_TEMPLATE/config.yml` links to Discussions.
5. **Issues**: labels from `.github/labels.yml` must exist before the canary workflow can open a `store-changed` issue. Sync them with the command below.
6. **Actions**: confirm Actions are allowed for the repository.

## 3. Create labels

```bash
gh label create problem-report --color d93f0b --description "A problem report from the extension health dialog"
gh label create store-changed --color fbca04 --description "A store page or API changed and a parser needs an update"
gh label create "store:epic" --color 1d76db --description "Epic Games Store adapter"
gh label create "store:steam" --color 1d76db --description "Steam adapter"
gh label create "store:gog" --color 1d76db --description "GOG adapter"
gh label create "store:indiegala" --color 1d76db --description "IndieGala adapter"
gh label create "store:prime" --color 1d76db --description "Prime Gaming adapter"
gh label create "store:itch" --color 1d76db --description "itch.io adapter"
gh label create "good first issue" --color 7057ff --description "Good for a first contribution"
gh label create "help wanted" --color 008672 --description "Extra help welcome"
gh label create enhancement --color a2eeef --description "New feature or request"
```

The same list with colors and descriptions lives in `.github/labels.yml` for reference.

## 4. Release

Pushing the tag `v1.1.0` starts `.github/workflows/release.yml`. It runs `npm run release`, extracts the release notes from `CHANGELOG.md`, attests provenance and creates the GitHub Release with:

- `lootclaimer-1.1.0-chrome.zip`
- `lootclaimer-1.1.0-firefox.zip`
- `lootclaimer-1.1.0-sources.zip`
- `SHA256SUMS.txt`

Watch it with `gh run watch` or the Actions tab. If provenance attestation fails because of repository settings, remove the "Attest build provenance" step from the workflow and log the change in `docs/DECISIONS.md`.

You can also create the release by hand with the files from `dist/`:

```bash
node scripts/extract-release-notes.mjs v1.1.0 > release-notes.md
gh release create v1.1.0 dist/lootclaimer-1.1.0-chrome.zip dist/lootclaimer-1.1.0-firefox.zip dist/lootclaimer-1.1.0-sources.zip dist/SHA256SUMS.txt \
  --title "LootClaimer 1.1.0" --notes-file release-notes.md --verify-tag
```

## 5. Manual steps if `gh` is not available

1. On GitHub, press **New repository**, owner `vivekmishra26`, name `lootclaimer`, Public, no template.
2. In the project folder run:

   ```bash
   git remote add origin https://github.com/vivekmishra26/lootclaimer.git
   git push -u origin HEAD:main
   git push origin v1.1.0
   ```

3. Add topics, Pages source, security settings, social preview and labels in the web UI as listed above.

## 6. After the first push

- Confirm the `checks` workflow passes on `main`.
- Confirm the `pages` workflow deployed and open <https://vivekmishra26.github.io/lootclaimer/>.
- Run the `live canary` workflow once with **Run workflow** to confirm it works from GitHub's runners.
- Check that the README badges resolve (checks, license, latest release).
- Add the live store listing URLs to `site/stores.json` after the stores approve the extension (see `store/SUBMISSION_STEPS.md`).

## 7. Commit identity before you push

The commits in this workspace use the placeholder identity `Freebuff <buffly@freebuff.local>` (two early commits use `Freebuff <cloud@freebuff.local>`). Before you push, set the identity you want in public history:

```bash
git config user.name  "Your Name"
git config user.email "123456+vivekmishra26@users.noreply.github.com"
```

GitHub gives every account a private no-reply address of the form `ID+vivekmishra26@users.noreply.github.com` (find `ID` under GitHub Settings -> Emails). Using it avoids exposing a personal email in the commit log.

The existing commits were made with the placeholder identity. To rewrite all of them to your name and email, run this once, **before** the first push:

```bash
NEW_NAME="Your Name" NEW_EMAIL="123456+vivekmishra26@users.noreply.github.com" scripts/set-author.sh
```

The script rewrites every commit from the root, moves the local tag `v1.1.0` to the rewritten commit and prints the result. Never run it after the repository is public and cloned, because it replaces every commit hash.
