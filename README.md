<p align="center">
  <img src="assets/brand/banner.png" width="100%" alt="LootClaimer · Chrome and Firefox" />
</p>

<p align="center">
  <a href="https://github.com/vivekmishra26/lootclaimer/releases"><img alt="Latest testing release" src="https://img.shields.io/github/v/release/vivekmishra26/lootclaimer?include_prereleases&amp;label=release&amp;color=315bcd" /></a>
  <a href="https://github.com/vivekmishra26/lootclaimer/actions/workflows/checks.yml"><img alt="Checks on main" src="https://img.shields.io/github/actions/workflow/status/vivekmishra26/lootclaimer/checks.yml?branch=main&amp;label=checks" /></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-315bcd" /></a>
  <a href="PRIVACY.md"><img alt="No telemetry" src="https://img.shields.io/badge/telemetry-none-167555" /></a>
</p>

# LootClaimer

Find free-to-keep games and limited-time assets across nine stores. Check offers on demand, schedule eligible claims and keep a searchable library in your browser. Use your existing store accounts without a separate LootClaimer login.

[Install](#install) · [First scan](#first-scan) · [Stores](#stores) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Documentation](docs/README.md)

## Install

**[v1.6.2 · Testing release](https://github.com/vivekmishra26/lootclaimer/releases/tag/v1.6.2)** · [Release notes](CHANGELOG.md) · [Checksums](https://github.com/vivekmishra26/lootclaimer/releases/download/v1.6.2/SHA256SUMS.txt)

| Download | Load the extracted package |
| --- | --- |
| [**Chrome ZIP**](https://github.com/vivekmishra26/lootclaimer/releases/download/v1.6.2/lootclaimer-1.6.2-chrome.zip) | Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. Keep the folder in place. |
| [**Firefox ZIP**](https://github.com/vivekmishra26/lootclaimer/releases/download/v1.6.2/lootclaimer-1.6.2-firefox.zip) | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select `manifest.json`. The unsigned add-on lasts until Firefox restarts. |
| [**Source ZIP**](https://github.com/vivekmishra26/lootclaimer/releases/download/v1.6.2/lootclaimer-1.6.2-sources.zip) | For developers and reviewers. Follow the [build guide](docs/BUILDING.md) to generate the browser packages. |

> [!IMPORTANT]
> Browser tests use sample offers. Live signed-in acquisitions still need verification. See [store testing status](docs/STATUS.md) before enabling automation.

## First scan

1. **Choose stores.** The welcome tab opens on first installation. Enable individual stores or select **Allow all nine stores** and approve site access. Reopen **Store setup** from Games or Settings at any time.
2. **Connect your account.** Select **Open & sign in** under a store. Finish signing in on its website in the same browser profile. If the status stays unclear, use **Settings → Check sign-in**.
3. **Check offers.** Choose **Games → Check now**. Review each offer, then select **Claim** or **Claim all**. Keep the browser open while tasks run.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screens/welcome-dark.png" />
  <img src="docs/screens/welcome-light.png" alt="Welcome page with live store switches and the optional Allow all nine stores button" width="100%" />
</picture>

## From offer to library

| Find an offer | Check ownership | See what happened |
| --- | --- | --- |
| ![Games with filters and claim actions](docs/screens/popup-results.png) | ![Library with export controls](docs/screens/popup-library.png) | ![Activity with a store filter and problem report](docs/screens/popup-activity.png) |
| Filter by store, hide offers or skip a queued game. | Search confirmed titles and export CSV or JSON. | Review results and copy a problem report for support. |

<sub>Captured in Chromium using sample games and simulated sessions.</sub>

**Auto-claim starts off.** Choose your schedule and store preferences in Settings, then enable Auto-claim in Games. Some offers require an account check, a license choice or consent. LootClaimer leaves these decisions to you.

**If a claim pauses**, use **Show task tab** and read the store prompt. If the result says **Unconfirmed**, check the store library before retrying. Cancelling a queue cannot reverse a submitted claim. [Queue recovery guide →](docs/TROUBLESHOOTING.md#paused-or-unconfirmed-claims)

## Stores

| Store | What to expect |
| --- | --- |
| Epic Games | Weekly offers and optional discount searches. Review age declarations and agreements yourself. |
| Steam | Free-to-keep promotions with optional review, tag and AI disclosure filters. |
| GOG | Find giveaways and review marketing consent on GOG before adding a game. |
| IndieGala | Check freebies and existing ownership. The daily wheel is optional. |
| Prime Gaming · Amazon Luna | Check eligible offers and supported redemption destinations. Sign-in and Prime eligibility are separate. |
| itch.io | Claim eligible giveaways. A free download alone does not establish ownership. |
| Fab | Find limited-time assets. Choose any required license on Fab. |
| Fanatical | Keep the English homepage open during scans. Complete key giveaways on Fanatical. |
| Ubisoft Connect | Browse qualifying US catalog offers and finish on Ubisoft after checking regional availability. |

## Privacy and support

Settings, claim history and saved redemption codes stay in your browser profile. LootClaimer uses existing browser sessions and never asks for your password. Store requests use the access you grant. Read the [privacy policy](PRIVACY.md) and [permission guide](docs/PERMISSIONS.md).

- **Something broke?** Open Health, copy the problem report and review it before [filing an issue](https://github.com/vivekmishra26/lootclaimer/issues/new/choose). Keep codes and account details private.
- **Found a security issue?** Follow the [private reporting instructions](SECURITY.md).
- **Want to help?** [Contribute](CONTRIBUTING.md), [add a store](docs/ADDING_A_STORE.md) or [buy me a coffee](https://buymeacoffee.com/vivek.x).

[MIT license](LICENSE) · Independent project. Store terms and regional restrictions apply.
