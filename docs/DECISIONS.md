# Decisions

One line per decision: decision, reason.

- License is MIT with original clean-room code; the reference project is GPL-3.0 and was studied for behavior only.
- Project layout uses root folders (`core/`, `adapters/`, `components/`, `entrypoints/`, `tests/`) with the `@/` alias, per Section 4.1.
- Adapters live in `adapters/<store>/`; thin WXT content-script entrypoints live in `entrypoints/<store>.content.ts` because WXT discovers entrypoints there.
- All stores start disabled; the user enables each store and grants its optional host access. Reason: least surprise and no install-time host sprawl.
- `docs/DECISIONS.md` entries for later phases are appended as they are made.
- Playwright smoke test cannot run in this VM (missing Chromium system libraries, no root). Marked MANUAL_VERIFY_NEEDED; scripts are in `tests/smoke/`.
- Epic slug resolution adds `urlSlug` as a last fallback because the live API returns `productSlug: "[]"` for the mystery offer.
- Epic mobile giveaways and 100% off sales extras are stored as settings only; they need signed-in store search and could not be checked live here.
- Steam free-license POST runs from the content script's isolated world. It is the same page origin with the same session cookies; injecting an inline MAIN-world script would be blocked by the store CSP.
- GOG live store state (Dec 2026) uses `sections.gog/v1/pages/...` keys with `body.sections[].sectionType` and a separate section payload key; the parser reads that shape and the documented `page.sections` shape. Live site wins.
- IndieGala daily wheel is not implemented; its toggle is stored but inert. Reason: opt-in flow needs a signed-in session that could not be checked here.
- The Luna GraphQL query text could not be captured live (needs a signed-in Prime session). `LUNA_FREE_GAMES_QUERY` follows Section 6.5 and is marked MANUAL_VERIFY_NEEDED; if the server rejects it, capture the real query from the signed-in claims page and paste it in `adapters/primegaming/api.ts`.
- Prime regional hosts: when Luna geo-redirects, the host is stored in `primeHost` and the request is refused with a clear message until the host is granted; the user re-toggles Prime Gaming after the redirect is detected. The popup does not yet show a dedicated "Allow regional host" button.
- Prime fallback tab check on Thursday/Friday is not implemented; the regular schedule covers Prime.
- Prime "no Prime membership" returns an empty list with loginState true and health OK; no tabs open.
- Steam review scores are fetched on each list run (no daily cache record); free-to-keep lists are short, so this stays polite.
- The live canary skips stores that answer 401/403/429 or a Cloudflare challenge instead of failing, per Section 8.
- Second-project layout: the project keeps its existing root folders (`config/`, `components/`, `core/`, `adapters/`) instead of a new `src/` tree. `config/brand.ts` and `config/links.ts` are the single source files the prompt calls `src/config/brand.ts` and `src/config/links.ts`.
- Brand banner and social preview text is rasterized with the Inter font from dev-only `@expo-google-fonts/inter` (OFL) because this VM has no system fonts. The font is not shipped in the extension.
- U2 Firefox fix: the built MV2 add-on loaded in real Firefox 153.5.1esr with no error (folder and zip, web-ext lint 0 errors). The real defects were two: (a) the manifest advertised Firefox 113 / Android 120 while `data_collection_permissions` requires Firefox 140 / Android 142, so `strict_min_version` is now 140.0 and `gecko_android.strict_min_version` 142.0 (both <= installed ESR 153.5.1); (b) Firefox MV2 has no `browser.scripting`, so optional-store content scripts were never registered — `core/runtimeScripts.ts` now falls back to `browser.contentScripts.register`. `diff-manifest` allows `browser_specific_settings` only when just the minimum versions increase.
- U2: two remaining `web-ext lint` warnings are `UNSAFE_VAR_ASSIGNMENT` from React DOM internals; kept and documented, not project code.
- U3/U4: "Check now" is a new `checkAll` runner shared with the scheduled run lock. It scans every adapter in the registry; per-store toggles only gate claiming. Auto-claim ON + list-only OFF claims only for stores that are enabled and have "Claim automatically" ON; otherwise nothing is claimed and the user gets Claim all / per-card Claim.
- U3: light tokens were darkened slightly (primary #2358d8, gold #8a5200, success #0f6b3f) to pass WCAG AA color contrast in axe; dark chips use a light on-soft color.
- U4: the Check now click waits up to 1.5 s for the native permission answer, then starts the scan anyway; this keeps the button working when a native prompt cannot be shown (automation/headless).
- U4 scope reduction (honest): the E2E test runs against the production build with optional hosts not granted (stores show access-needed, Steam reports none); network fixture mocking / build:e2e fixture mode and the live smoke were not implemented in this session.

- 2026-12-24: Start with reliability improvements on the restored 1.2.0 UI; HEAD explicitly reverted the G0-G7 redesign, so do not automatically restore it from the handover. Preserve the pre-existing popup CSS edit.
- 2026-12-24: Deduplicate active/waiting claims by store and game key; allow explicit retries after completion. Keep pacing after failed tab operations. Scan summaries distinguish queued work from confirmed acquisitions and incomplete checks from empty stores.
- 2026-12-25: Use one serialized durable coordinator for claims and redemptions. Save creation intent before opening a uniquely marked extension staging page, and save the tab assignment before store navigation. Only successful tab enumeration proves absence; removal rejection, timeouts, and unknown ownership retain the lock.
- 2026-12-25: Store documents get one attempt lease, checked with tab, expected path/origin, document ID when available, and an isolated content-script ownership probe. Uncertain reloads/redirects pause for manual review rather than replay checkout. Only top-frame assignments are automated; iframe-only Microsoft flows remain manual.
- 2026-12-25: Persist server Retry-After deadlines and conservative global backoff for both listing and queue starts. Use existing alarms with a one-minute reconciliation heartbeat plus opportunistic timers. Explicit retry never bypasses a cooldown.
- 2026-12-25: Replace code-derived pending redemption IDs with opaque UUIDs before queueing; never put redemption codes in the durable queue or task target URL. Existing pending records remain the code source.
- 2026-12-25: Keep the existing CSS edit untouched (blob 23f082313cd5117583d4bd1372e33bf2fd770aef). Release artifacts must come from a clean detached worktree so source archives and builds agree.
- 2026-12-25: The user's later request for publishing/public release supersedes the phase prompt's version/tag deferral. Prepare 1.3.0 as a public prerelease/testing release because real signed-in store QA and Firefox signing remain pending. Do not advertise signed-in acquisitions as tested or marketplace availability.
- 2026-12-26: First-install setup supersedes the earlier U3/U4 behavior: Check now and Retry store only scan, and Scan never races a permission dialog. Direct Allow/store-toggle actions request optional access. New installs default automatic claiming off; existing settings are preserved. Popup claim preflight explains access and sign-in requirements before enqueueing, and background rejects bulk requests atomically if a selected store is known signed out or missing access.
- 2026-12-26: Refresh sign-in from existing permitted store tabs without checkout or code injection. A missing receiver/unknown page clears stale login to unknown rather than asserting success or failure. Observe late page login changes separately from the one-attempt claim lifecycle. Serialize per-store login writes to avoid lost updates.
- 2026-12-27: Games is the home tab. Only Games renders setup, the scanner, queue progress, queue actions and results. Switching tabs resets the popup scroll position and leaves the background queue intact.
- 2026-12-27: Enabling a store controls scheduled listing independently of per-store automatic claim consent. Manual scans and retries only list offers. Keep the existing periodic alarm when the worker restarts. Remove controls for unimplemented mobile, sales and wheel options, while preserving saved preferences.
- 2026-12-27: Steam and IndieGala age gates require the user. Reject unavailable offers, ambiguous totals, untrusted game links and unknown redemption targets. A download alone does not establish library ownership.
- 2026-12-27: Treat positive Steam and Prime ownership signals as confirmed offer records. Serialize scan and queue writes. Keep new claims separate from discoveries, and distinguish external Prime redemption from ownership on the target store. Preserve existing local records in schema 3.
- 2026-12-27: Bundle React without its optional dynamic HTML assignment paths. Fail closed when the dependency changes. Firefox lint runs with warnings as errors. The validator-only compatibility helper supplies the missing domhandler isTag export after updating domutils. No findings are filtered.

## 1.4.0

- Fab is optional and manual because license selection requires user review. Required installation hosts stay unchanged.
- Hidden offers remain eligible for automatic claims and are excluded from visible bulk actions.
- Confirm a free wheel spin before interacting and keep Steam activation manual. Never count a prize as library ownership.
- Preserve weekly Epic results when supplementary listings fail. Only matching public listing tabs can supply fallback cards.
- Keep previously dormant Prime destinations disabled on upgrade. Recheck consent when assigning automatic tasks.

## 1.4.1

- Allow Fab direct adds after checking all license tiers again on the exact product page. Stop for license selection, checkout or dialogs.
- Allow Steam key form filling only on the registration page. Never check the agreement box. The queue can proceed after the user reviews and checks it.
- Reminders share the existing notifications grant and require separate opt-in. Deduplicate by store, offer and deadline.

- Steam disclosure checks are optional and omit credentials. When enabled, unreadable disclosures block automatic claiming. Schema 5 removes legacy Prime links from listings while keeping saved codes.

- Read store session status in the matching top-level tab when available. Never accept itch.io creator subdomains as account authorities. Keep partial bulk claiming an explicit action.

- Open the regular itch.io games page and reuse an existing verification tab. Sign-in checks only observe the main store page. A challenged listing pauses requests for 15 minutes or until a confirmed sign-in check.
- After a pre-click security pause, the same tab and product path may restore the Continue control across a document change. It receives no game until explicit continuation. A challenge after submission remains unconfirmed.
- Prefer the live Fab navigation and structured user state to an extension-origin anonymous response. A library link is visible to anonymous visitors and cannot establish sign-in.

- Identify waiting entries and active attempts separately so stale Skip actions cannot remove a different game. Keep queued skips local to the current run. Dispatched claims are unconfirmed if interrupted and require an explicit retry.
- Skip leaves redemption codes and wheel tasks alone, respects manual pauses and store deadlines, and closes only a proven queue tab.

- Derive offer reviews from the full saved queue history. Only a separate, active, non-overlapping promotion can clear a prior price, region or missing-offer stop automatically. Unknown submissions always require deliberate review.
- Conflicting Steam final prices stop the request. Require a visible Epic checkout total and keep hidden controls and receipt templates out of claim decisions.

- Give a new tab up to ten seconds to commit its unique extension URL. Never navigate on a pending URL alone. Recover may release an old staging pause only for the same unissued attempt, unique tab and unchanged target.

- Cancellation ends after confirmed tab closure. Keep interrupted submissions under review and preserve cooldowns. A final unconfirmed game report may release the next game after tab closure, while verification, rate limits and uncertain tab ownership remain blocking.
- A missing store tab can reuse recent positive sign-in evidence for 15 minutes. Never renew the timestamp from the cached value. A live sign-out or challenge supersedes it.

- Release a leftover closing hold only after tab absence is confirmed and the queue is empty. Showing a task checks the attempt and page but cannot submit or close it. Accept Steam title slug changes for the same app ID and GOG locale changes for the same game slug.

- Firefox live scan revealed nested GOG section records sharing the page prefix. Match only page paths and resolve exact section IDs within that page.
- The itch.io free grid contains ordinary downloads and partial discounts. Keep them browsable, require a 100% listing discount and explicit claim control for acquisition, and never follow a download-only link as proof of ownership.
- A Luna 403 identifies the blocked request step. It provides no sign-out evidence.
- Fab showed a purchase-panel “View in My Library” link alongside a CAPTCHA iframe. Read that ownership marker before deciding whether a license action needs help. During scans, recheck only already-open, matching product tabs. Never click a control in this check.
- Treat a successful Luna tab listing as a manual offer sync. Keep blocked requests without usable cards visible in Health. Only an explicit membership response can establish that a user lacks Prime. The Settings sign-in check may refresh listings without acquiring anything.
