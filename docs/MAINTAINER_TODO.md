# Maintainer checklist

## Before tagging

- [ ] Compare `package.json`, the lockfile, brand version, changelog, README download links and package names.
- [ ] Refresh sample screenshots with `npm run screenshots`. Check narrow layouts and both color schemes.
- [ ] Review the [permission snapshot](../release/permissions-snapshot.json) and privacy disclosures against shipped behavior.
- [ ] Run the [release checks](PUBLISH_GUIDE.md) from a clean checkout.

## Before recommending a stable build

- [ ] Verify fresh installation, upgrade and permission denial in branded Chrome and Firefox.
- [ ] Record signed-in results for all nine stores in [manual QA](MANUAL_QA.md). Separate existing ownership, new claims and manual offers.
- [ ] Check recovery after browser restart, sign-out, an uncertain result and manual checkout confirmation.
- [ ] Verify release assets, checksums, documentation links and the landing page using [post-push checks](POST_PUSH_CHECKS.md).
- [ ] Review [store submission requirements](../store/SUBMISSION_STEPS.md) and prepare the [artwork](../store/assets/CHECKLIST.md). Add listing URLs to `site/stores.json` only after approval.
