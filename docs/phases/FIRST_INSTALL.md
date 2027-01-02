# First-install guidance — 2026-12-26

Scope: an in-popup setup walkthrough, explicit store-access guidance, and actionable claim prerequisites. Preserve the existing local popup style edit. No new permissions or store checkout logic.

Defects found in source: first-run instructions were a dismissible paragraph; Scan raced a native permission prompt against a 1.5-second timer; granting access could scan and auto-claim; manual Retry store could auto-claim; claims entered the queue before checking known sign-out; settings permission requests followed an awaited storage write, risking loss of the click gesture.

Changes: persistent three-step navigation, reopenable Setup, direct Allow buttons, no-access Scan guidance, scan-only manual checks and retries, auto-claim off on new installs, atomic bulk claim preflight, and background/queue checks for known sign-out. Unknown login is explicitly described and requires acknowledgement in the popup; actual store scripts still determine whether a claim can proceed. Permission and login are separate. Denied access and request failures are shown inline.

Verification: 347 unit/component tests pass, TypeScript passes, Chrome and Firefox builds pass. Chromium fixture setup test covers fresh install, no-store scan, denied optional access, saved setup step, and signed-out bulk rejection with an empty queue. No real store network, purchase, or signed-in claim was used. Native permission dialog acceptance and real account sign-in remain manual QA.

## Follow-up audit: stale login and failure recovery

Root causes: content scripts read login only at initial load; the confirmation button reread stored state; already-open tabs may predate content-script registration; Steam treated an incomplete header as signed out; concurrent login writes could overwrite another store. Login now has a separate read-only refresh message, mutation/focus observation, unknown-state recovery, and serialized persistence. No login observation invokes claiming. Failed/no-op queue requests show feedback, and durable results retain safe explanations for priced, missing, region-limited, changed and unconfirmed offers.

Expanded verification: 352 unit/component tests, real Chromium fixture transitions from signed-out to signed-in without a reload or queued claim, setup and queue recovery, manifest permission diff, Firefox lint, repository health, claims wording, workflows, CSS, site and permission justifications. Browser fixtures cannot establish compatibility with a live signed-in account. Review native permission acceptance, authentication redirects/challenges, and one real free claim per store before calling this a stable release.
