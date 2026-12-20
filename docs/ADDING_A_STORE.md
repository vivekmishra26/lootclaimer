# Adding a store adapter

A store adapter is self-contained. The runner, claim queue, popup, settings and background never name a store; they read the adapter registry. This guide uses the itch.io adapter (shipped in 1.0.0) as a worked example.

## The short path

Adding a store touches only these places:

1. `adapters/<store>/` (new folder)
2. `core/registry.ts` (one import and one entry)
3. `core/accessGroups.ts` (optional host group, if the store is new)
4. `entrypoints/<store>.content.ts` (thin runtime content-script entry)
5. `tests/fixtures/<store>/` and `tests/unit/<store>.test.ts`
6. Docs: `MANUAL_QA.md`, `STATUS.md`, `PERMISSIONS.md`, `DECISIONS.md`

`scripts/assert-extensible.mjs` checks that an adapter commit stays inside those paths and that the registry lists the new adapter.

## 1. Adapter folder

Look at the itch.io adapter:

```text
adapters/itch/
  index.ts           adapter metadata and list()
  list.ts            pure parser parseItchFree(html)
  claim.content.ts   claim script that runs in the store page
```

### index.ts

```ts
import type { StoreAdapter } from '@/core/adapter';
import { parseItchFree } from './list';

export const itchAdapter: StoreAdapter = {
  id: 'itch',
  displayName: 'itch.io',
  accessGroup: 'itch',
  contentMatches: ['https://itch.io/*', 'https://*.itch.io/*'],
  loginUrl: 'https://itch.io/login',
  list: async (ctx) => { /* fetch listing, parse, return ListResult */ },
  claimMode: 'tab',
  claimUrl: (game) => game.url,
  parsers: { free: parseItchFree },
};
```

Key rules:

- Parsers are pure functions over strings so the same code runs in unit tests, the canary and the extension.
- Throw `StoreChangedError` when the page no longer has the expected structure. Do not return an empty list on a changed page.
- Return an empty list only when the page is valid and really has no free games.
- `claimMode: 'tab'` means the background opens a tab, and the content script claims the game. `claimMode: 'redeem-via-other-store'` is only for code redemptions.

### list.ts

- Read the free listing from a public page or public API.
- Extract key, title, URL, optional description, image, end date and traits (mature flag, review score).
- Keep URLs absolute and stable. The game key must not change between runs.

### claim.content.ts

- Export a `claim(game, ctx)` function that runs in the store page.
- Use `textContent` and `aria-label` matches rather than brittle nth-child paths where possible.
- Detect signed-out state and return `{ status: 'signed-out' }`.
- Detect "already owned" and return `{ status: 'already-owned' }`.
- Detect region blocks and return `{ status: 'unavailable-region' }`.
- Never click a paid, purchase or subscription button.
- If a page needs a reload, return `{ status: 'failed', reason: 'reload-once' }`; the background keeps the tab and the assignment.

## 2. Registry

In `core/registry.ts` add:

```ts
import { itchAdapter } from '@/adapters/itch';
export const ADAPTERS: StoreAdapter[] = [ /* ... */ itchAdapter ];
```

The popup Settings, store chips, health panel and runner all pick it up from this array.

## 3. Optional host group

In `core/accessGroups.ts` add an `OPTIONAL_GROUPS` entry with display name and origins. Never add the store host to `CORE_HOST_PERMISSIONS`; install-time hosts stay at the two allowed hosts. Add the runtime content-script matches in `RUNTIME_CONTENT_SCRIPT_MATCHES` if the claim page needs a script.

## 4. Content-script entrypoint

`entrypoints/itch.content.ts` is a thin file:

```ts
import { defineContentScript } from 'wxt/sandbox';
import { runClaimBridge } from '@/core/contentBridge';
import { claimItch } from '@/adapters/itch/claim.content';

export default defineContentScript({
  matches: ['https://itch.io/*', 'https://*.itch.io/*'],
  registration: 'runtime',
  main() {
    runClaimBridge({ platform: 'itch', claim: claimItch });
  },
});
```

The shared bridge sends `claimTabReady`, waits for the background assignment, runs the claim and reports the outcome. A normal browsing tab gets no assignment and does nothing.

## 5. Fixtures and tests

- Save the live page as `tests/fixtures/<store>/<name>-YYYY-MM-DD.html` (or `.json`). Remove personal data.
- Test: live fixture parses, expected game count and key fields, changed page throws `StoreChangedError`, empty list is safe, signed-out and already-owned claim outcomes.
- Add a canary case in `tests/canary/stores.canary.ts` if the listing is public while signed out. The canary skips stores that answer 401/403/429 or a Cloudflare challenge.

## 6. Docs and honesty

- Add signed-in checks to `docs/MANUAL_QA.md` as `MANUAL_VERIFY_NEEDED`.
- Add the store row to `docs/STATUS.md`. Status starts as "Awaiting signed-in verification"; change it only after you really did the signed-in run.
- Add the host group to `docs/PERMISSIONS.md` and run `node scripts/list-network-hosts.mjs --write-privacy` to refresh the appendix in `PRIVACY.md`.
- Record design choices in `docs/DECISIONS.md`.
- Update the labeler in `.github/labeler.yml` and `.github/labels.yml` if you want a store label.

## 7. Checks before a pull request

```bash
npm run compile
npm test
npm run build && npm run build:firefox
node scripts/permission-diff.mjs dist/chrome-mv3/manifest.json dist/firefox-mv2/manifest.json release/permissions-snapshot.json
npm run canary
node scripts/assert-extensible.mjs HEAD
```

If the new optional host group is intentional, update the reviewed snapshot with `--update` in the same pull request and say so in the description.
