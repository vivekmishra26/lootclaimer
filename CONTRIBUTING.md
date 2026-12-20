# Contributing to LootClaimer

Thanks for your help. This guide covers setup, tests, adding a store, and the safety rules every pull request must follow.

## Ground rules

- **Never** add handling for passwords, cookies, tokens or payment data.
- **Never** add captcha solving or bypass code.
- **Never** add tracking, analytics or remote code.
- **Never** add new install-time permissions or install-time host permissions. New store hosts go in an optional group in `core/accessGroups.ts`.
- **Never** click a paid button or a button that could spend money.
- Be honest in docs and issues: a flow is "Fixture-tested" or "Awaiting signed-in verification" until a real signed-in run is recorded in `docs/MANUAL_QA.md`.

A pull request that breaks any of these rules is closed.

## Setup

```bash
git clone https://github.com/vivekmishra26/lootclaimer.git
cd lootclaimer
npm ci
npm run compile
npm test
npm run build
npm run build:firefox
```

Requirements: Node 24 (see `.nvmrc`) and npm 10 or newer.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run dev:firefox` | WXT dev build |
| `npm run compile` | TypeScript check, no emit |
| `npm test` | Vitest unit and component tests |
| `npm run build` / `npm run build:firefox` | Build Chrome MV3 and Firefox MV2 into `dist/` |
| `npm run canary` | Live signed-out parser check against store endpoints |
| `npm run screenshots` | Build and capture popup screens into `docs/screens/` |
| `npm run build:icons` / `npm run build:brand` | Regenerate icons, banner and social preview |
| `npm run release` | Build zips and `SHA256SUMS.txt` |
| `node scripts/diff-manifest.mjs` | Compare built manifests with the 1.0.0 baseline |
| `node scripts/permission-diff.mjs ...` | Compare built manifests with the reviewed permission snapshot |
| `node scripts/check-repo-health.mjs` | Check required files, links and forbidden placeholders |
| `node scripts/assert-extensible.mjs HEAD` | Check the latest commit stayed inside the adapter path |

## Adding a store adapter

Follow `docs/ADDING_A_STORE.md`. Short version:

1. Create `adapters/<store>/` with `list.ts`, `claim.content.ts`, `index.ts` and any parsers. Keep every store-specific selector, URL and label inside that folder.
2. Add the adapter to the `ADAPTERS` array in `core/registry.ts`.
3. Add or extend an optional host group in `core/accessGroups.ts`. Never add install-time hosts.
4. Add `entrypoints/<store>.content.ts` as a thin wrapper that calls the shared content bridge.
5. Save a dated page capture in `tests/fixtures/<store>/` and write unit tests in `tests/unit/<store>.test.ts`.
6. Add a signed-out canary case in `tests/canary/stores.canary.ts` if the listing page is public.
7. Update `docs/MANUAL_QA.md`, `docs/STATUS.md`, `docs/PERMISSIONS.md` and `docs/DECISIONS.md`.

## Capturing fixtures

Save the page HTML or API JSON exactly as the store returned it, plus the date in the file name, for example `tests/fixtures/gog/giveaway-2026-12-20.html`. Remove or avoid personal data before committing: no cookies, no account names, no order ids. Fixtures are test-only and are not packed into the extension zips.

## Tests

- Put pure logic tests in `tests/unit/`. Use happy-dom for DOM work and `fakeBrowser` from `wxt/testing` for storage.
- Parser tests must cover the live fixture, a "store changed" case and an empty list or not-signed-in case where it applies.
- Do not weaken or delete existing tests to make a change pass. Extend `tests/unit/manifestGuard.test.ts` if you touch the manifest.
- Run `npm test` and `npm run compile` before you open a pull request.

## Commit style

Use short imperative subjects, optionally prefixed with a scope:

```text
epic: handle new gate text
fix: keep pending code after redeem retry
docs: explain Firefox temporary add-on
```

## Pull request checklist

- [ ] `npm run compile` and `npm test` pass
- [ ] Both builds pass
- [ ] Manifest diff passes if the manifest changed
- [ ] No new permissions, no credentials, no tracking, no captcha bypass
- [ ] Docs and status tables are honest and up to date
- [ ] No secrets, tokens or personal data in code, fixtures or screenshots

## Reporting bugs and security issues

- Bugs: open a "Problem report" issue and paste the scrubbed report from the popup Health panel.
- Store changes: open a "Store page changed" issue.
- Security: use GitHub Security Advisories as described in `SECURITY.md`. Do not open a public issue.
