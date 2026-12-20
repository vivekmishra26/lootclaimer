# Changelog

All notable changes to LootClaimer are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
