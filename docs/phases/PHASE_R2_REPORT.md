# Phase R2 report: Branding and visual assets

## What was built

- `config/brand.ts`: product name, tagline, version, `BRAND_COLORS`, `LIGHT_TOKENS`, `DARK_TOKENS`. Popup `style.css` now carries the two new tokens (`--accent-2`, `--accent-2-soft`); a test compares every token with `config/brand.ts`.
- `assets/brand/logo.svg`, `logo-mono.svg`, `wordmark.svg`: original art (gold download arrow into a white gift box on a blue tile). No store logos or brand art.
- `scripts/build-icons.mjs` (`npm run build:icons`) renders `public/icon/{16,32,48,96,128}.png` with `@resvg/resvg-js`.
- `scripts/build-brand-images.mjs` (`npm run build:brand`) renders `assets/brand/banner.png` (1600x480) and `assets/brand/social-preview.png` (1280x640) from SVG, plus their `.svg` sources. Text uses Inter from dev-only `@expo-google-fonts/inter` (no system fonts in this VM).
- `npm run build` and `npm run build:firefox` run `build:icons` first.
- `assets/brand/README.md`; `tests/unit/brand.test.ts` (7 tests).

## Gate output (real)

```text
$ node scripts/build-icons.mjs
wrote public/icon/16.png (425 bytes) ... wrote public/icon/128.png (2289 bytes)
$ node scripts/build-brand-images.mjs
wrote assets/brand/banner.png (85979 bytes)
wrote assets/brand/social-preview.png (97211 bytes)
$ sha256sum -c  (second run of both scripts) -> all OK (idempotent)
$ file assets/brand/*.png public/icon/*.png
banner.png: PNG image data, 1600 x 480
social-preview.png: PNG image data, 1280 x 640
public/icon/16.png ... 128.png: PNG image data, 16x16 ... 128x128
$ npm run compile -> exit 0
$ npm test -> Test Files 19 passed (19) / Tests 221 passed (221)
$ npm run build / build:firefox -> pass; manifest icons: {"16":"icon/16.png","32":"icon/32.png","48":"icon/48.png","96":"icon/96.png","128":"icon/128.png"} in both dist/chrome-mv3 and dist/firefox-mv2
```

The rendered `social-preview.png` and `public/icon/128.png` were viewed and look correct (text visible, mark legible).

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| Brand in `config/brand.ts` (name, tagline, 2 accents, neutrals, light/dark) | Yes | `config/brand.ts`; prompt path mapped, see DECISIONS | - |
| CSS variables in popup in sync | Yes | `brand.test.ts` token comparison | Added `--accent-2` tokens |
| Original logo SVG + mono + wordmark | Yes | `assets/brand/*.svg` | - |
| `scripts/build-icons.mjs` PNG 16/32/48/96/128 via resvg | Yes | output above | - |
| Manifest icons both browsers | Yes | manifest dump above | - |
| Banner 1600x480 and social preview 1280x640 "name + tagline + Chrome · Firefox · Open source", no store logos | Yes | `assets/brand/README.md`, viewed PNG | - |
| `assets/brand/README.md` | Yes | file | - |
| `npm run build:icons`, `npm run build:brand` clean and idempotent | Yes | sha256sum checks | Fixed .svg files being written as PNG |
| PNG dimensions asserted by test (exact) | Yes | `tests/unit/brand.test.ts` | - |
| Grep proves no third-party store brand assets | Yes | brand test scans brand assets for store names and remote URLs | - |
