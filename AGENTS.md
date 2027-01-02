# LootClaimer contributor instructions

- Read docs/STATUS.md and docs/DECISIONS.md before changing store behavior. Repository evidence takes precedence over older handovers.
- Work in verified phases: record scope, reproduce defects, implement, run appropriate checks, and report evidence and remaining gaps honestly.
- Preserve unrelated local edits. Never force-push or rewrite public history. Do not commit generated builds, node_modules, credentials, or release archives.
- Keep this MIT implementation original. The GPL reference is for product behavior comparison, not copied source.
- Do not add install-time permissions without explicit justification and review. Optional store access must be requested through a user action.
- Never spend money: abort when a free item or zero checkout total cannot be established.
- Never read or store passwords, bypass CAPTCHA, add telemetry or load remote executable code. User interaction is required for account challenges.
- Never describe fixtures, synthetic screenshots, queued tasks, or signed-out smoke tests as successful signed-in claims.
- Keep support prompts dismissible, optional, and subject to the existing rate limit.
