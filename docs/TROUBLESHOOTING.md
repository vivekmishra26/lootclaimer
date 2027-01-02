# Troubleshooting

[Documentation](README.md) · [Store status](STATUS.md) · [Permissions](PERMISSIONS.md)

Open **Health** in the popup. Check which store failed and whether the problem concerns access, sign-in, offer discovery or an individual claim.

## Installation and updates

- **No welcome page** — Updates and reloads keep your previous setup. Open **Games → Store setup**. If that link is missing, verify the extracted browser folder contains both `manifest.json` and `welcome.html`.
- **Chrome still shows the old popup** — Extract the new Chrome package into a clean folder. For an existing unpacked installation, replace the contents at the original extension path, then choose **Reload** on `chrome://extensions`. Removing the extension can erase local data.
- **Firefox lost the extension** — Temporary add-ons expire at restart. Load the Firefox manifest again from `about:debugging#/runtime/this-firefox` and check site access.
- **No manifest found** — Unzip the browser package. The source archive needs a build first.

## Sign-in and store access

1. In **Settings**, enable the store and grant requested access. A denied permission can be requested again with the store switch.
2. Use **Open & sign in** or **Log in**. Keep the store open in the same regular browser profile and finish verification there.
3. Return to LootClaimer and select **Check sign-in**. Reload a store page opened before installation once if it has no active verification challenge.
4. Select **Check now** in Games. A successful login does not guarantee a free offer or an eligible account.

| Symptom | What to do |
| --- | --- |
| Luna shows a signed-in account but no offers | Open **Claim Games** on Luna. Keep that page open and recheck. **My Collection** shows ownership. Prime membership and eligibility vary by offer. |
| itch.io or Fab repeats verification | Complete the challenge in its existing tab. Avoid repeated reloads and duplicate tabs. If the challenge persists, wait before trying again. |
| Fanatical needs an open tab | Open the English homepage, wait for cards to load and check again. |
| Ubisoft shows free games but no giveaways | Free-to-play entries and trials do not qualify as free-to-keep offers. |
| Auto-claim does nothing | Check the main switch, the individual store switch, **List only**, filters and schedule. Keep the browser running. The initial grace period can delay automatic work. |

## Paused or unconfirmed claims

| State | Next action |
| --- | --- |
| Waiting for you | Select **Show task tab**. Complete any required challenge yourself. Only agree to terms you understand and proceed only when the total is zero. |
| Epic personal confirmation | After you act, leave the task tab open. The extension watches for confirmation for up to ten minutes. Use **Continue on tab** if prompted. |
| Stuck on Preparing your claim | Leave the task tab open and choose **Recover**. If ownership cannot be verified, inspect the tab yourself before closing it. |
| Unconfirmed | Check the exact game in the store library first. Retry only if you know the claim did not complete. |
| Rate limited | Wait for the cooldown. Repeated retries can prolong the delay. |

**Skip** leaves a game out of the current run. **Cancel queue** stops remaining work. Neither can undo a request already sent to a store.

## Reporting a problem

Use **Health → Copy problem report**. Review it and remove account identifiers, private links and redemption codes before [opening an issue](https://github.com/vivekmishra26/lootclaimer/issues/new/choose). Include the extension version, browser, store and last visible step. Report security concerns [privately](../SECURITY.md).
