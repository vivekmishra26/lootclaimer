# Building LootClaimer from source

This page lets anyone, including add-on reviewers, rebuild the exact packages that are published in a release.

## Requirements

- Node.js **24.22.1** (the release was built with this version; `.nvmrc` says `24`)
- npm **11.19.1**
- Git
- A shell with `zip`, `unzip` and `sha256sum` (Linux or macOS; on Windows use WSL or Git Bash)

No system browser is needed to build. The build does not download anything except npm packages from `package-lock.json`.

## Steps

```bash
git clone https://github.com/vivekmishra26/lootclaimer.git
cd lootclaimer
git checkout v1.1.0
npm ci
npm run compile
npm test
npm run build           # Chrome MV3 -> dist/chrome-mv3
npm run build:firefox   # Firefox MV2 -> dist/firefox-mv2
npm run release         # zips + SHA256SUMS.txt in dist/
```

`npm ci` installs the exact dependency versions from `package-lock.json`. The build itself is offline after that: WXT bundles the extension and `scripts/build-icons.mjs` reads `assets/brand/logo.svg`.

## Outputs

In `dist/`:

- `lootclaimer-1.1.0-chrome.zip` (Chrome, Edge and other Chromium browsers)
- `lootclaimer-1.1.0-firefox.zip` (Firefox, signed or temporary add-on)
- `lootclaimer-1.1.0-sources.zip` (source tree, created with `git archive` from the release tag)
- `SHA256SUMS.txt`

Verify the checksums:

```bash
cd dist
sha256sum -c SHA256SUMS.txt
```

## What is inside the Firefox package

- `manifest.json` (MV2, version 1.1.0, icons 16 to 128, `homepage_url`)
- `background.js`, `popup.html`, `content-scripts/`, `chunks/`, `_locales/`, `icon/`, `assets/`
- `LICENSE`

The package contains no source maps and no test fixtures. The content script `content-scripts/steam.js` is declared in the manifest; all other store content scripts are registered at runtime with `browser.scripting.registerContentScripts` after the user grants that store's optional host permission. This lets the install-time hosts stay at two store hosts.

## Reproducing the build notes for reviewers

1. Use the Node and npm versions above.
2. Run the commands in the same order.
3. The only tooling scripts that run during the build are `scripts/build-icons.mjs`, which rasterizes `assets/brand/logo.svg` with `@resvg/resvg-js`, and WXT.
4. Dev-only dependencies used by tooling (icon rendering, brand images, validation, tests) are not packed into the extension packages.

## Running the extension from the build

- Chrome: `chrome://extensions` -> Developer mode -> Load unpacked -> `dist/chrome-mv3`
- Firefox: `about:debugging#/runtime/this-firefox` -> Load Temporary Add-on -> `dist/firefox-mv2/manifest.json`

## Other commands

| Command | Purpose |
|---|---|
| `npm run build:icons` | Regenerate `public/icon/*.png` from the logo SVG |
| `npm run build:brand` | Regenerate the README banner and social preview |
| `npm run screenshots` | Capture popup screens with Playwright (needs browser system libraries) |
| `npm run canary` | Signed-out live parser canary |
| `npm run bump-version minor` | Bump version, brand constant and changelog skeleton (needs clean git) |
| `node scripts/extract-release-notes.mjs v1.1.0` | Print the changelog section for a tag |
| `node scripts/check-repo-health.mjs` | Repository file and link checks |
| `node scripts/list-network-hosts.mjs` | List every network host in shipped code |
