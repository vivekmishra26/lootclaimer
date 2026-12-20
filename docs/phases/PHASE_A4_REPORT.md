# Phase A4 report: defensive UI review without a browser

Date: 2026-12-20

## What changed

- Added `tests/unit/app-render.test.tsx` (jsdom + `axe-core`), which mounts the real `App` with the fake extension storage:
  1. First-run welcome: welcome card present, four footer links with the correct `href`, `target="_blank"` and `rel="noopener noreferrer"`, Settings About section with version, MIT license and five links, no support card below 5 claims.
  2. Games from all six stores: seven filter chips (All + six stores), one card per store, no welcome card.
  3. Run in progress: status text from `runState`, Claim now disabled and labelled Working.
  4. Health error dialog: opens from the Health button, shows the store status and message, has the Report a problem link with `rel="noopener noreferrer"`, closes from the close button.
  - Every state fails on any `console.error` or `console.warn` call.
  - The support card is checked at 4 claims (hidden), 5 claims (shown) and with `SUPPORT.enabled = false` (hidden, footer drops to 3 links).
  - An axe scan runs on all four states with `color-contrast` disabled (jsdom has no layout or paint). Serious and critical violations: 0.
- Fixed one minor axe finding: `entrypoints/popup/App.tsx` put `role="tabpanel"` on `<main>`, which is not an allowed role for the `main` landmark. The tab panel is now a `<div role="tabpanel">` inside `<main>`. This is a markup-only change; no behaviour changed.
- Added `scripts/check-css.mjs`: light and dark token sets, `:focus-visible` outline, 360 px body width rule and narrow-width media query, no `@import` and no remote `url()`.
- Added `scripts/check-site.mjs`: viewport meta, `prefers-color-scheme` handled in `site/style.css`, no external resource requests, link domains limited to the project facts, local assets and links exist, `stores.json` values are `null` or `https`, and store buttons stay disabled with "Coming soon" and `href="#"` while `stores.json` is `null`.
- Added two tests to `tests/unit/permissions.test.ts` for the Firefox quirk where the popup closes during the permission prompt: `completePendingPermission()` enables the store when the host was granted and leaves it off (and clears the marker) when it was denied.
- Added `axe-core` as a dev dependency.
- Added the manual visual check steps to `docs/MAINTAINER_TODO.md` and the pending-visual-check sentence to `docs/STATUS.md` and `README.md`.
- `site/index.html` passes `html-validate` (exit 0).

## Exit Gate output

```text
$ npm run compile && npm test && npm run build && npm run build:firefox
a4-exit=0
 Test Files  24 passed (24)
      Tests  262 passed (262)
✔ Finished in 1.243 s
$ node scripts/check-css.mjs
[check-css] OK: light and dark tokens (7), :focus-visible outline, 360px width rule, no @import or remote url()
$ node scripts/check-site.mjs
[check-site] OK: viewport meta, dark mode CSS, relative resources only, allowed link domains, Coming soon buttons, site assets present
$ npx html-validate site/index.html
(no output, exit 0)
$ npx vitest run tests/unit/permissions.test.ts tests/unit/app-render.test.tsx
 Test Files  2 passed (2)
      Tests  17 passed (17)
$ node scripts/check-claims.mjs
[check-claims] OK: 71 files scanned for verified/works claims; 1 adapter bullets checked against git history, 11 context bullets logged
$ node scripts/check-repo-health.mjs
[check-repo-health] OK: 45 required files, 48 markdown files, 15 YAML files, 29 URLs checked
$ npx markdownlint-cli2 "**/*.md" "#node_modules"
Summary: 0 issues in 0 files
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| Headless DOM render test for 4 states with console errors failing the test | Yes | `tests/unit/app-render.test.tsx`; 6 new tests; 262 tests pass | Created |
| Footer links (4), About section, support prompt rules asserted | Yes | Tests "state 1" and "support card follows the rules" | Created |
| `scripts/check-css.mjs` tokens, focus, 360 px, no external fonts/images | Yes | `[check-css] OK` output | Created |
| axe + jsdom on four states, fix serious/critical | Yes | axe serious/critical = 0; one minor `aria-allowed-role` fixed in `App.tsx` | Fixed markup |
| Landing page checks: html-validate, no external requests, viewport, dark mode, disabled Coming soon buttons | Yes | `scripts/check-site.mjs`, `html-validate` exit 0 | Created script |
| Firefox pending-permission background path test | Yes | `tests/unit/permissions.test.ts` new cases; 11 tests pass | Added tests |
| Pending human visual check recorded in STATUS, README, MAINTAINER_TODO with steps | Yes | `docs/STATUS.md`, `README.md` Screenshots section, `docs/MAINTAINER_TODO.md` "Visual check of the popup" (10 steps) | Updated |
| Both builds green | Yes | `a4-exit=0`, Firefox build finished | Ran |
