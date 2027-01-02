# Building LootClaimer from source

This page lets anyone, including add-on reviewers, rebuild the exact packages that are published in a release.

## Requirements

- Node.js **24.24.0** (the release was built with this version; `.nvmrc` says `24`)
- npm **12.2.3**
- Git
- A shell with `zip`, `unzip` and `sha256sum` (Linux or macOS; on Windows use WSL or Git Bash)

No system browser is needed to build. The build does not download anything except npm packages from `package-lock.json`.

## Steps

```bash
# In the extracted source folder or the matching Git checkout
npm ci
npm run compile
npm test
npm run build           # Chrome MV3 -> dist/chrome-mv3
npm run build:firefox   # Firefox MV2 -> dist/firefox-mv2
npm run lint:firefox
# For a clean Git checkout only
npm run release
node scripts/verify-release.mjs
```

`npm ci` installs the exact dependency versions from `package-lock.json`. The build itself is offline after that: WXT bundles the extension and `scripts/build-icons.mjs` reads `assets/brand/logo.svg`.

The source archive has no Git history. You can build and load both browser directories from it. For checking the ZIP files and checksums from a release, keep all three ZIP files together with their matching `SHA256SUMS.txt`.

## Outputs

In `dist/`:

- `lootclaimer-1.6.2-chrome.zip` (Chrome, Edge and other Chromium browsers)
- `lootclaimer-1.6.2-firefox.zip` (Firefox, unsigned temporary add-on)
- `lootclaimer-1.6.2-sources.zip` (source tree, created with `git archive` from the current commit)
- `SHA256SUMS.txt`

Verify the checksums:

```bash
cd dist
sha256sum -c SHA256SUMS.txt
```

## What is inside the Firefox package

- `manifest.json` (MV2, version 1.6.2, icons 16 to 128, `homepage_url`)
- `background.js`, `popup.html`, `welcome.html`, `queue-stage.html`, `content-scripts/`, `chunks/`, `_locales/`, `icon/`, `assets/`
- `LICENSE`

The package contains no source maps or test fixtures. The manifest declares the Steam content script. Other store scripts register only after the user grants access. Chromium uses `scripting.registerContentScripts` and Firefox MV2 can also use `contentScripts.register`.

## Reproducing the build notes for reviewers

1. Use the Node and npm versions above.
2. Run the commands in the same order.
3. WXT builds the extension after `scripts/build-icons.mjs` renders the icons. The build configuration disables React's two dynamic HTML assignments. The Firefox lint command loads `scripts/compat/web-ext.cjs` to provide the older selector interface using patched dependencies. The release script checks permissions and treats validator warnings as errors.
4. Dev-only dependencies used by tooling (icon rendering, brand images, validation, tests) are not packed into the extension packages.

## Running the extension from the build

- Chrome: `chrome://extensions` -> Developer mode -> Load unpacked -> `dist/chrome-mv3`
- Firefox: `about:debugging#/runtime/this-firefox` -> Load Temporary Add-on -> `dist/firefox-mv2/manifest.json`

## Other commands

| Command | Purpose |
|---|---|
| `npm run build:icons` | Regenerate `public/icon/*.png` from the logo SVG |
| `npm run build:brand` | Regenerate the README banner and social preview |
| `npm run screenshots` | Capture popup screens with Playwright using system Chromium or the executable specified by `LC_CHROMIUM` |
| `npm run canary` | Signed-out live parser canary |
| `npm run bump-version minor` | Bump version, brand constant and changelog skeleton (needs clean git) |
| `node scripts/extract-release-notes.mjs v1.6.2` | Print the changelog section for a tag |
| `node scripts/check-repo-health.mjs` | Repository file and link checks |
| `node scripts/list-network-hosts.mjs` | List every network host in shipped code |
