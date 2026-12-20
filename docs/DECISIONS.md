# Decisions

One line per decision: decision, reason.

- License is MIT with original clean-room code; the reference project is GPL-3.0 and was studied for behavior only.
- Project layout uses root folders (`core/`, `adapters/`, `components/`, `entrypoints/`, `tests/`) with the `@/` alias, per Section 4.1.
- Adapters live in `adapters/<store>/`; thin WXT content-script entrypoints live in `entrypoints/<store>.content.ts` because WXT discovers entrypoints there.
- All stores start disabled; the user enables each store and grants its optional host access. Reason: least surprise and no install-time host sprawl.
- `docs/DECISIONS.md` entries for later phases are appended as they are made.
