# Troubleshooting

Start with the popup **Health** panel. It shows the last result for each store, a **Try again** button and **Copy problem report**.

## The popup says "Sign in needed" or a card shows a store as signed out

LootClaimer uses the browser session you already have. Open the store's login link from **Settings** (the "Log in" link next to the store), sign in, then press **Claim now**.

- Prime Gaming needs an active Prime membership for most offers. Without Prime, the list comes back empty and the store shows OK.
- If you cleared cookies for the store or use a separate browser profile, sign in again in this profile.

## A captcha appeared during a claim

Epic can show hCaptcha on checkout. LootClaimer does not solve captchas. It brings the tab to the front, shows a notice in the page, and waits up to 10 minutes for you. Pass the captcha and the claim continues by itself.

If the tab was closed or the wait ran out, the claim stops safely. Press **Claim now** or **Try again** later.

## Cloudflare "Just a moment" loop

Pass the check in the open tab. The Epic content script waits for the page to reload and asks again for its assignment. If the loop does not end, close the tab, wait a few minutes, and try again. Repeated instant retries can make Cloudflare stricter.

## A store page says "Store page changed"

The store changed its HTML or API shape. Open the Health panel, press **Copy problem report**, and open a "Store page changed" issue. The fix is in `adapters/<store>/`; see `docs/ADDING_A_STORE.md` for how parsers and fixtures are organised.

## Firefox is slow at checkout or the claim tab takes long

Firefox MV2 tabs load more slowly on Epic checkout. The claim queue waits for the tab to finish loading before it clicks anything. Do not click inside the background tab while a claim is running; it can move the page state that the script is waiting for.

## Automatic runs did not start right after install

The first automatic run waits 30 minutes after install so you have time to sign in. Pressing **Claim now** cancels that wait. Also check:

- **Auto-claim** is switched on in the popup header.
- The store toggle is on in **Settings** and its host access was granted.
- The browser is running. Alarms run while the browser is open.

## Nothing happens on a background tab (MV3 worker sleep)

Chrome can stop an idle service worker after about 30 seconds. LootClaimer keeps long waits alive by polling the tab at most once every 3 seconds while it waits. If a claim still stalls, press **Try again** in Health. The pending tab record is cleared safely and the game is retried later.

## How to read the activity log

Open the **Activity** tab in the popup. It keeps the last 300 lines with a time, level and store. **Clear** removes the log. The log stays in your browser only. It never contains codes, cookies or tokens.

## How to copy a problem report

1. Open the popup and press **Health**.
2. Press **Copy problem report**. The text is scrubbed: emails, URL queries and hashes, cookies, tokens, passwords, redeem-style codes, long opaque strings and long numbers are removed. Pending codes are not included.
3. Paste it into a "Problem report" issue. If the report is short enough, the **Report a problem** button on the same dialog opens the issue form with the report already in the body; a very long report falls back to a link that asks you to paste the copied text.

## A Prime code is stuck in "Codes to redeem"

- The target store is off or its host access was not granted: turn it on in Settings, then press **Retry**.
- The target store is Epic Games or Amazon Games: those codes are redeemed by hand. Press **Open**.
- The store page changed: the code is never deleted. Copy it by hand from the list before dismissing.
- Codes are stored locally and appear only in the popup and the redeem flow.

## A game is listed but skipped

Cards explain why:

- **In library**: you already have it.
- **Skipped: mature content**: turn off "Skip mature content" in Settings.
- **Skipped: review score below N%**: lower or clear the Steam review threshold.
- **Not available in your region**: the store refused the claim for your region. It is not retried for 30 days.

## I turned a store off, but the extension still has its access

Turning a store off stops all use of its host access but does not revoke the browser permission. To remove it, open the extension's site access settings in the browser (Chrome: `chrome://extensions` -> Details -> Site access) or remove the extension.

## Where do I report something?

- Bugs: "Problem report" issue form.
- Store breakage: "Store page changed" issue form.
- Security: private report through GitHub Security Advisories, see `SECURITY.md`.
