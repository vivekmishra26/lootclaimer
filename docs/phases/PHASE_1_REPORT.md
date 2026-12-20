# Phase 1 report: Scaffold, tooling, core types

## What was built

- WXT 0.20 + React 19 + TypeScript strict + Vitest project with scripts: dev, dev:firefox, build, build:firefox, compile, test, zip, zip:firefox, canary.
- `core/`: `types.ts`, `errors.ts`, `constants.ts`, `storage.ts` (typed schema + `migrateState`/`runMigrations`), `log.ts` (ring buffer), `messaging.ts` (typed message union), `attempts.ts` (retry interval math), `accessGroups.ts`, `manifest.ts`, `runtimeScripts.ts`, `adapter.ts`, `registry.ts`.
- `config/brand.ts` with `PRODUCT_NAME`.
- `wxt.config.ts`: two install-time hosts only; all other origins optional via `build:manifestGenerated`.
- `public/_locales/en/messages.json`, `LICENSE` (MIT), README with disclaimer, docs files.

## Commands run (real tails)

```text
> lootclaimer@1.0.0 compile
> tsc --noEmit
(exit 0, no output)

> lootclaimer@1.0.0 test
> vitest run
 ✓ tests/unit/storage.test.ts (8 tests)
 ✓ tests/unit/manifestGuard.test.ts (6 tests)
 ✓ tests/unit/errors.test.ts (9 tests)
 ✓ tests/unit/attempts.test.ts (9 tests)
 Test Files  4 passed (4)
      Tests  32 passed (32)

> npm run build
 ✔ Built extension in 383 ms  (dist/chrome-mv3)

> npm run build:firefox
 ✔ Finished in 486 ms (dist/firefox-mv2)
```

Generated `dist/chrome-mv3/manifest.json` has `host_permissions` = `["https://store.steampowered.com/*","https://store-site-backend-static-ipv4.ak.epicgames.com/*"]` and 13 `optional_host_permissions`.

## Self-Diff (Phase 1 vs reference `wxt.config.ts`, `package.json`)

| Behavior / edge case in reference | Present in mine? | Evidence | Action taken |
|---|---|---|---|
| Two install-time hosts only, rest optional | Yes | `core/accessGroups.ts`, `tests/unit/manifestGuard.test.ts` | - |
| Gecko fixed id, min version, `data_collection_permissions: none` | Yes | `wxt.config.ts`, manifestGuard test | - |
| Runtime content scripts excluded from host permissions | Yes | `core/runtimeScripts.ts`, `core/manifest.ts` | - |
| `optional_permissions: ['notifications']` | Yes | `wxt.config.ts` | - |
| Static content-script matches must not become install-time hosts | Yes | `tests/unit/manifestGuard.test.ts` | - |
| WXT + React 19 + Vitest + happy-dom | Yes | `package.json`, `vitest.config.ts` | - |
| Canary vitest config | Yes | `vitest.canary.config.ts` (suite added in Phase 8) | - |

## Open risks

- WXT resolved to 0.20.27; Vite 8 ignores `esbuild.legalComments`; harmless.
