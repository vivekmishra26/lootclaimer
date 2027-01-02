# Changelog

All notable changes to LootClaimer are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.6.2] - 2027-01-01

### Getting started

Download the Chrome or Firefox ZIP below and extract it. Chrome users can load the folder through **Load unpacked**. Firefox users can load the manifest as a temporary add-on. See the [installation guide](https://github.com/vivekmishra26/lootclaimer#install).

### Changes

- Choose individual stores or grant access to all nine from the new welcome page. Reopen **Store setup** from Games or Settings.
- Open a store directly from Games and refresh the sign-in status when returning to the extension.
- Recheck offer eligibility and the task deadline before dispatch. Preserve uncertain results for review after a failed save.
- Keep Epic certification manual and watch for confirmation before advancing the queue.
- Refresh the documentation, sample screenshots and package verification instructions.

### Testing limits

Signed-in acquisitions need further verification. Firefox builds are unsigned. Review any unconfirmed claim in the store library before retrying.

## [1.6.1] - 2027-01-01

- Check Fanatical and Ubisoft Connect account menus in authorized tabs. Show sign-in status independently of manual claims.
- Explain when Luna needs Claim Games and retry the offer sync when that page loads. Keep sign-in feedback beside the store controls.

## [1.6.0] - 2026-12-31

- Add optional Fanatical and Ubisoft Connect listings. Finish claims on the store and use reminders when a deadline is available.
- Show Luna offers from an open tab when the listing request is blocked. Keep manual offers separate from automatic claims.
- Improve Firefox session detection, ownership checks and queue recovery. Ask for personal confirmations on Epic and leave marketing consent to the user on GOG.
- Move first-run store selection to Settings and remove the guided setup screens.
- Harden claim button selection, uncertain submissions and automatic redemption settings.

## [1.5.7] - 2026-12-28

- Clear stale cancellation holds after the original task tab is gone. Show task tab helps locate a paused task without repeating a claim.
- Recognize Steam title redirects, localized GOG product pages and fragment changes in the same document. Show the running version in the popup.

## [1.5.6] - 2026-12-28

- Clear completed cancellations so a fresh Claim all can start. Keep uncertain claims under Needs review while continuing other games after confirmed tab closure.
- Keep recent sign-in evidence for up to 15 minutes when a store tab is unavailable. Sign-outs and verification challenges still take priority.

## [1.5.5] - 2026-12-28

- Wait for Firefox to load the task tab before navigating. Recover can resume an older staging pause after confirming the exact tab, attempt and offer.

## [1.5.4] - 2026-12-28

- Show blocked and uncertain claims under Needs review with individual retry controls. Exclude them from bulk claims, reminders and the badge.
- Check Steam final prices for conflicts and require visible Epic checkout evidence. Limit blank Epic checkout waits to two minutes.

## [1.5.3] - 2026-12-27

- Added Skip next to individual waiting and current games on the Games tab.
- Retain progress and skipped results when reopening the popup. An interrupted store request requires review before a retry.

## [1.5.2] - 2026-12-27

- Use the Fab account menu and account data on the live page after Epic sign-in.
- Open itch.io on its games page. Reuse existing verification tabs and stop extra sign-in requests.
- Pause claims during security verification. Restore Continue on tab when the store returns to the same item without submitting a claim automatically.
- Show Fab and itch.io sign-in status or a check button on Games.

## [1.5.1] - 2026-12-27

- Recheck GOG, Fab, itch.io and Prime Gaming sessions in existing tabs, including tabs opened before site access was granted.
- Update the claim requirements as sign-in changes and offer a separate action to claim only ready games.

## [1.5.0] - 2026-12-27

- Added Steam tag exclusions and an optional AI disclosure check.
- Added monthly Library filters, ownership filters, store counts and CSV export.
- Added Arabic navigation, Epic retry recovery and clearer proxy errors.
- Removed sensitive Prime claim links from saved listings and improved report redaction.

## [1.4.1] - 2026-12-27

- Added ten guided topics, setup shortcuts and optional six-hour reminders.
- Added assisted Steam key activation and guarded free Fab additions. Users review agreements themselves.
- Improved recovery after permission removal and distinguished redemption confirmations from game ownership.

## [1.4.0] - 2026-12-27

### Added

- Optional Fab discovery with manual license review, Epic discount filters, daily wheel checks and saved Steam keys.
- Search, hiding and restoration, Library sorting and JSON export, and translations for common controls in 21 locales.
- Opt-in Amazon and Epic redemption for Prime codes, with copy and manual recovery.

### Fixed

- Catch up on overdue scans at startup, schedule upcoming Epic releases and recognize redirects to the same Epic product.
- Calculate Steam review percentages from counts. Recheck automatic settings at task handoff.
- Require specific code fields and fresh redemption confirmation. Preserve pending codes on uncertain results.

## [1.3.4] - 2026-12-27

### Fixed

- Improved dark mode on Games, Library, Settings, Activity and Health, including native controls, system preferences and reopening the popup.
- Keep confirmed free Steam rows and Prime claims in Library. Record existing ownership in Activity, skip repeat submissions and avoid counting them as new claims. Prime codes may still require redemption.
- Repair incomplete local ownership records when upgrading. Auto-claim stays off when the preference is missing.
- Recheck GOG giveaway status, disable dynamic HTML rendering in the popup and update dependencies. Release builds now check Firefox warnings and the permission snapshot.
- Real signed-in acquisition tests and Firefox signing are still pending.

## [1.3.3] - 2026-12-27

### Fixed

- Kept setup, manual scans, progress and queue controls on Games. Fixed clipped layouts, keyboard focus, empty filters, failed clipboard feedback and retry messages.
- Separated store enablement from scheduled claiming and fixed saved schedule changes, interrupted checks, concurrent store results and permission recovery.
- Tightened offer eligibility, store link validation and checkout checks. Age prompts require the user. Download access alone cannot confirm library ownership.
- This testing build still needs live signed-in store checks and Firefox signing. The production dependency audit reported no advisories. Development tools have 21 reported advisories.

## [1.3.2] - 2026-12-26

### Fixed

- Added persistent in-extension setup and explicit access/sign-in guidance.
- Refresh stale sign-in from open store tabs; observe login UI changes without replaying claims.
- Keep manual scans read-only and automatic claiming off on new installs.
- Explain failed and unconfirmed queue outcomes and show rejected/no-op requests.
- Remains a testing release: real signed-in store verification and Firefox signing are pending.

## [1.3.1] - 2026-12-26

### Fixed

- Hide ineffective Resume controls during sign-in and recovery; show a paused indicator instead of a spinning activity icon.
- Space and wrap queue controls for keyboard and pointer use.
- Retains the testing-release limitations documented for 1.3.0.

## [1.3.0] - 2026-12-25

### Added

- Durable shared claim/redemption queue with persisted ordering, assignment, progress and cooldowns.
- Pause, Resume, Cancel queue, Recover, Continue on tab and explicit retry controls.
- An isolated Chromium fixture check for sign-in handoff, popup reopening and cancellation.

### Fixed

- Timeout, human handoff and failed/delayed closure no longer release a live task tab's lock.
- Queue startup reconciles extension-owned staging tabs and pauses ambiguous interrupted work instead of replaying checkout.
- Duplicate submissions and stale, mismatched or untrusted reports are rejected. Redemption codes stay in pending records; queued IDs and target URLs do not contain codes.
- HTTP 429 Retry-After deadlines and fallback backoff survive restarts. Bulk transport failures are surfaced without fan-out.
- Epic checkout confirmation requires a known zero total, including free-labelled buttons. Steam ambiguous responses and Prime timeouts are unconfirmed, not successful.
- Scan startup failures release the scan lock; scan summaries distinguish queued games from acquisitions and incomplete checks from empty stores.

### Testing release limitations

- This is a public testing release, not a claim of signed-in store verification. No real orders or redemptions were submitted during this phase.
- Interrupted or navigated documents can require closing the task tab and checking the store library before an explicit retry. Microsoft iframe-only redemption is not automated by the top-frame-only assignment guard.
- Chrome Web Store, Firefox Add-ons and Edge publication/signing are separate and remain pending. Firefox ZIPs are unsigned developer/test packages.

## [1.2.0] - 2026-12-21

### Added

- Redesigned popup: dark and light themes (System / Light / Dark in Settings), new header with status pill, hero Check now card with progress bar and Cancel, store status strip, cover thumbnails with an opt-out switch, and an original empty-state illustration.
- Real "Check now": scans every store in the registry, shows per-store results (`n free`, none, sign in, access needed, error, changed), claims only for stores with "Claim automatically" on, and offers Claim all and per-card Claim in manual or list-only mode.
- Settings: theme, Show cover images, per-store Claim automatically, and a Grant button for missing host access. Activity tab gains a store filter and Copy problem report.
- Firefox: optional-store content scripts register through `browser.contentScripts.register` when `browser.scripting` is absent (MV2).

### Fixed

- Firefox manifest: minimum versions raised to Firefox 140 and Firefox for Android 142 so `data_collection_permissions` matches the declared minimum (both at or below the installed ESR 153.5.1).
- Color contrast: light and dark tokens adjusted so axe reports no serious or critical contrast problems.

## [1.1.1] - 2026-12-20

### Changed

- Version bumped to 1.1.1. No permission, optional host or content script changed from 1.1.0.
- The popup tab panel is now a `<div role="tabpanel">` inside `<main>` instead of a `<main>` element with the tab panel role.

### Fixed

- Accessibility: removed the `aria-allowed-role` finding on the popup main landmark.
- Release tooling: extension zips now use a fixed mtime and sorted entries, so a clean clone builds byte-identical packages.

## [1.1.0] - 2026-12-20

### Added

- Brand assets: new logo, icons (16, 32, 48, 96, 128), README banner and social preview.
- Popup footer with links: GitHub, Report a problem, Star on GitHub, and an optional Buy Me a Coffee link.
- Settings "About" section with version, license, project links and the disclaimer.
- Optional support card: shown after 5 claimed games at most once every 30 days. "Maybe later" snoozes for 30 days; "Don't show again" hides it forever. Controlled by `SUPPORT.enabled` in `config/links.ts`.
- Health dialog "Report a problem" button that opens a GitHub issue form with the scrubbed diagnostics prefilled (or a "paste the copied report" note when the report is too long for a URL).
- Public repository files: contributing guide, code of conduct, security policy, issue and pull request templates, CI workflows for checks, canary, release, CodeQL and GitHub Pages.
- Static landing page under `site/` for GitHub Pages.
- Release tooling: `npm run release`, `npm run bump-version`, checksums and a tag-driven release workflow.
- Store submission kit under `store/` for Chrome, Firefox and Edge.

### Changed

- Extension version is now 1.1.0. The 1.1.0 package adds no permissions, no optional hosts and no content scripts compared with 1.0.0.
- Manifest gained `homepage_url` (the repository URL). Permissions are unchanged from 1.0.0.
- Public privacy statement, permissions table, troubleshooting guide, architecture notes and "Adding a store" guide.

### Fixed

- GOG giveaway parsing handles the store state shape captured on 2026-12-20.
- Epic slug resolution falls back to `urlSlug` when `productSlug` is empty.

## [1.0.0] - 2026-12-20

### Added

- First release. Auto-claim schedule (hourly, every 6 hours, every 12 hours, once a day, plus a 30-minute grace after install).
- Stores: Epic Games Store, Steam, GOG, IndieGala, Prime Gaming (Amazon Luna) with pending-redemption list, and itch.io.
- itch.io store adapter: free games listing and "Download or claim" page flow.
- Popup with Games, Settings and Activity tabs, store filter chips, skip rules (mature content, Steam review threshold), list-only mode, notifications, health panel and scrubbed problem report.
- Minimal permissions: only the Steam store host and the Epic promotions API host are install-time; every other host is optional and requested when its store is turned on.
- Tests: unit and component tests, live signed-out canary, manifest guard and permission snapshot.

[Unreleased]: https://github.com/vivekmishra26/lootclaimer/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/vivekmishra26/lootclaimer/releases/tag/v1.1.1
[1.1.0]: https://github.com/vivekmishra26/lootclaimer/releases/tag/v1.1.0
[1.0.0]: https://github.com/vivekmishra26/lootclaimer/releases/tag/v1.0.0
