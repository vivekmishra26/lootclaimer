# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 1.1.x | Yes |
| 1.0.x | No (upgrade to 1.1.x) |
| Older | No |

## Reporting a vulnerability

Report vulnerabilities privately through GitHub Security Advisories:

1. Open <https://github.com/vivekmishra26/lootclaimer/security/advisories/new>
2. Describe the problem, the affected version, the browser, and the steps to reproduce.
3. Do not open a public issue and do not include real passwords, session cookies, tokens or redeem codes.

Please do not test against other people's accounts or store systems you do not own. Use your own accounts only.

## What counts as a vulnerability

- The extension reads, stores, logs or sends credentials, cookies, tokens or payment data.
- The extension clicks a paid button or can spend money.
- The problem report contains secrets that were not scrubbed, or a link leaks a redeem code.
- A web page can trigger a claim or redeem action without the user enabling the store and starting a run.
- The extension loads or runs remote code, or sends data to a host that is not a store host or the pages linked in the popup.
- A permission is requested at install time that is not one of the two documented hosts, or an optional permission is requested without a user action.
- Code execution through a crafted store page or fixture.

## Out of scope

- Store-side security issues. Report those to the store.
- The store terms question of whether automated claiming is allowed. That is a product and policy question, not a vulnerability.
- A captcha appearing during a claim. LootClaimer does not solve captchas; the tab waits for the user.
- Phishing or account takeover on the store side.

## What to expect

- Acknowledgment of the report: within 3 days.
- Initial assessment: within 7 days.
- A fix or mitigation plan for confirmed issues: within 30 days for high severity issues, or a clear reason if more time is needed.
- Credit in the release notes if you want it.

## Safe harbor

We consider security research and reporting that follows this policy to be authorized and in good faith. We will not pursue legal action or ask GitHub to act against researchers who report issues privately through Security Advisories, avoid privacy violations and data destruction, and give us reasonable time to fix the issue before public disclosure.
