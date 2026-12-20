# Phase R1 report: Baseline audit and honesty fixes

## Environment

- Project dir: `/workspace/chats/f6d762119e250dcffba3fbd2`
- Node v24.22.1, npm 11.19.1
- `git log --oneline -3` at start:
  - `00e8c31 phase 10: hardening, packaging, docs and final verification`
  - `b68cc6b phase 9: prove extensibility by adding itch.io adapter through the registry only`
  - `b78b93f phase 8: quality layer (skip rules, notifications, problem report, canary, CI, permission diff, i18n test)`
- Working tree at start: clean.

## Baseline gate (real output)

```text
rm -rf node_modules dist .output .wxt && npm ci      -> exit 0
npm run compile                                      -> exit 0
npm test                                             -> Test Files 18 passed (18) / Tests 214 passed (214)
npm run build                                        -> exit 0
npm run build:firefox                                -> exit 0
```

## Popup render check

| Step | Tried | Result |
|---|---|---|
| a. `node tests/smoke/popup-smoke.mjs docs/screens/popup-phase3.png` | Yes | Failed: Chromium cannot start (`error while loading shared libraries: libglib-2.0.so.0`) |
| b. `npx playwright install chromium` | Not needed | Playwright browsers are already present in `~/.cache/ms-playwright` (chromium-1260); the missing pieces are system libraries |
| b2. `npx playwright install --with-deps` | No | Needs root (`apt-get`); no root in this VM |
| c. System browser | No | No `google-chrome`, `chromium` or `firefox` binary; `libglib-2.0.so` is absent from the filesystem |
| d. Maintainer script | Yes | Added `npm run screenshots` (`scripts/screenshots.mjs`): builds the extension, seeds a demo state into `chrome.storage.local`, captures Games, Settings, Activity and dark Games screens; logged in `docs/MAINTAINER_TODO.md` |

No screenshot was produced here. `docs/screens/` stays empty until the maintainer runs `npm run screenshots`. Nothing was fabricated.

## Deliverables

- `docs/STATUS.md`: truth table per store with only "Fixture-tested" and "Awaiting signed-in verification".
- `docs/MAINTAINER_TODO.md`: prioritized checklist.
- `scripts/screenshots.mjs` + `npm run screenshots`.

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| Record git log, status, Node version | Yes | above | - |
| Clean install + baseline gates | Yes | above, 214 tests | - |
| Try popup render in order a-d, log which worked | Yes | table above | Added `npm run screenshots` and a checklist item |
| Create `docs/STATUS.md` | Yes | `docs/STATUS.md` | - |
| `STATUS.md` zero uses of "verified" except legend | Yes | grep check below | Avoided the word; legend uses "verification" |
| Create `docs/MAINTAINER_TODO.md` | Yes | `docs/MAINTAINER_TODO.md` | - |
