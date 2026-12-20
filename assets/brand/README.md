# Brand assets

Original art for LootClaimer. No third-party store logos or brand art are used anywhere. Store names appear only as plain text in docs and the UI.

## Files

| File | Size | Purpose |
|---|---|---|
| `logo.svg` | 128 x 128 viewBox | Source logo mark: gold download arrow into a white gift box on a blue rounded tile |
| `logo-mono.svg` | 128 x 128 viewBox | Single-color mark (`currentColor`) for monochrome use |
| `wordmark.svg` | 760 x 160 | Mark plus the product name and tagline |
| `banner.svg` / `banner.png` | 1600 x 480 | README banner |
| `social-preview.svg` / `social-preview.png` | 1280 x 640 | GitHub social preview ("LootClaimer", tagline, "Chrome · Firefox · Open source") |

Generated icons live in `public/icon/`: `16.png`, `32.png`, `48.png`, `96.png`, `128.png`.

## Colors

Defined once in `config/brand.ts` (`BRAND_COLORS`, `LIGHT_TOKENS`, `DARK_TOKENS`). The popup CSS variables in `entrypoints/popup/style.css` mirror the tokens; `tests/unit/brand.test.ts` fails if they drift apart.

| Token | Light | Dark |
|---|---|---|
| Accent | `#2f6df6` | `#6b9bff` |
| Accent 2 (reward gold) | `#b86e00` | `#ffc53d` |
| Background | `#f5f6f8` | `#14161a` |
| Surface | `#ffffff` | `#1d2026` |
| Text | `#16181d` | `#eef1f5` |
| Muted text | `#5b6270` | `#9aa3b2` |
| Border | `#d9dde5` | `#343a45` |

The logo tile uses `#2f6df6`, the arrow and ribbon use `#ffc53d`, and the box uses white so the mark stays readable on light and dark toolbars.

## Regenerate

```bash
npm run build:icons   # assets/brand/logo.svg -> public/icon/{16,32,48,96,128}.png
npm run build:brand   # inline SVG -> assets/brand/{banner,social-preview}.{svg,png}
```

Both scripts are idempotent: running them again gives byte-identical files.

The banner and social preview use the Inter font (SIL Open Font License) from the dev-only `@expo-google-fonts/inter` package. The font is not shipped in the extension.
