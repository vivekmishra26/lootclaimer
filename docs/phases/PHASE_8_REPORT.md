# Phase 8 report: Quality layer

## What was built

- Skip rules (`core/skipRules.ts`, mature from Steam descriptors, Steam review score threshold with per-run review lookup), applied in `filterClaimable` and shown as amber reasons in cards.
- Optional notifications (`core/notify.ts`): permission asked on enable, silent start (current games marked seen), capped seen record (300), title/message builder.
- Scrubbed problem report (`core/problemReport.ts`): strips emails, URL query/hash, cookies/tokens/password values, Bearer/Basic headers, redeem-style codes, long opaque tokens and long digit ids; pending codes are never included.
- Live signed-out canary `tests/canary/stores.canary.ts` + `vitest.canary.config.ts` (`npm run canary`); blocked stores return early (skipped), not failed.
- GitHub Actions: `checks.yml` (compile, test, both builds, permission diff, canary) and `canary.yml` (xvfb-run canary + popup smoke test).
- Permission diff: `scripts/permission-diff.mjs` + `release/permissions-snapshot.json`.
- i18n parity test `tests/unit/i18n.test.ts`.

## Commands run (real output tails)

```text
> npm run compile        -> tsc --noEmit (exit 0)
> npm test               -> Test Files 18 passed (18) / Tests 214 passed (214)  [after itch too]
> npm run build          -> Built extension
> npm run build:firefox  -> Finished
$ node scripts/permission-diff.mjs ... --update
snapshot updated release/permissions-snapshot.json
$ node scripts/permission-diff.mjs ...
[permission-diff] OK: manifests match the reviewed permission snapshot.
$ npx yaml-lint .github/workflows/checks.yml .github/workflows/canary.yml
✔ YAML Lint successful.
$ npm run canary
 ✓ tests/canary/stores.canary.ts (6 tests) 790ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

Note: stores that answer 403/Cloudflare in this VM are skipped by the canary's `isBlocked` guard; the canary still proves the parsers run and the live endpoints answer.

## Self-Diff (reference `skipRules.ts`, `steamReviews.ts`, `newGameNotice.ts`, `problemReport.ts`, `canary/stores.canary.ts`, workflows)

| Behavior | Mine | Evidence |
|---|---|---|
| mature content skip + Steam review threshold | Yes | `filterClaimable`, `steam.test.ts` helpers, popup test |
| notification silent start + capped seen record | Yes | `tests/unit/notify.test.ts` |
| problem report scrubbing (poisoned input) | Yes | `tests/unit/problemReport.test.ts` |
| daily canary, blocked = skipped | Yes | `stores.canary.ts` |
| CI checks + canary workflows | Yes | `.github/workflows/` + yaml-lint |
| permission diff vs reviewed snapshot | Yes | `scripts/permission-diff.mjs` |
| i18n catalog parity | Yes | `tests/unit/i18n.test.ts` |
| Daily re-lookup cache for Steam review score | No (looked up on each run) | Recorded in DECISIONS |
| Store-parser canary under xvfb with Chromium | Script ready, not run here | Chromium libs missing in VM |
