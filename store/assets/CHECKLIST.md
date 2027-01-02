# Store assets checklist

Only real captures go into listings. Nothing here is fabricated or mocked up as if it were a real store screenshot.

## What exists in the repository

| Asset | Size | File | Use |
|---|---|---|---|
| Icon 128 | 128 x 128 PNG | `public/icon/128.png` (inside both packages) | Chrome Web Store icon (required), Edge store logo can be reused at 300 x 300 when upscaled by Edge; check Edge's preview |
| Icons 16, 32, 48, 96 | exact sizes | `public/icon/` | Extension toolbars and management pages |
| Logo SVG | scalable | `assets/brand/logo.svg` | Source for any new size |
| README banner | 1600 x 480 | `assets/brand/banner.png` | README and repository, not a store asset |
| Social preview | 1280 x 640 | `assets/brand/social-preview.png` | GitHub social preview |
| Landing page social image | 1280 x 640 | `site/assets/social-preview.png` | Open Graph and Twitter cards |

## What the maintainer must produce

| Store | Asset | Requirement | Status |
|---|---|---|---|
| Chrome Web Store | Screenshots | At least one, 1280 x 800 or 640 x 400 PNG or JPEG | Real popup renders exist in `docs/screens/`; compose 1280 x 800 or 640 x 400 from them with a script, caption sample data |
| Chrome Web Store | Small promo tile | 440 x 280 PNG or JPEG | Missing; can be made from `assets/brand/banner.png` with the brand colors |
| Chrome Web Store | Marquee promo (optional) | 1400 x 560 | Optional |
| Firefox Add-ons (AMO) | Screenshots | At least one, any size, 1280 x 800 recommended | Real popup renders exist in `docs/screens/`; compose from them with a script |
| Microsoft Edge Add-ons | Store logo | 300 x 300 PNG | Missing; render from `logo.svg` |
| Microsoft Edge Add-ons | Screenshots | At least one, 1280 x 800 or 640 x 480 | Real popup renders exist in `docs/screens/`; compose from them with a script |
| Microsoft Edge Add-ons | Small promo tile | 440 x 280 | Missing; same as Chrome |

## How to capture real screenshots

On a desktop with a normal browser and Playwright system libraries installed:

```bash
npm ci
npm run screenshots
```

This builds the Chrome extension, loads it in Chromium with a demo state seeded into `chrome.storage.local`, and writes:

- `docs/screens/popup-games.png` (360 x 720, 2x)
- `docs/screens/popup-settings.png`
- `docs/screens/popup-activity.png`
- `docs/screens/popup-games-dark.png`

Review the images before uploading. They contain only demo game titles, not real account data. For wider 1280 x 800 store screenshots, capture the popup on a 1280 x 800 page with the same seeded state, or compose several popup captures side by side on the brand navy background. Do not add fake store logos, ratings, download counts or verification badges.
