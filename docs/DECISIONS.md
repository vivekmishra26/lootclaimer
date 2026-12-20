# Decisions

One line per decision: decision, reason.

- License is MIT with original clean-room code; the reference project is GPL-3.0 and was studied for behavior only.
- Project layout uses root folders (`core/`, `adapters/`, `components/`, `entrypoints/`, `tests/`) with the `@/` alias, per Section 4.1.
- Adapters live in `adapters/<store>/`; thin WXT content-script entrypoints live in `entrypoints/<store>.content.ts` because WXT discovers entrypoints there.
- All stores start disabled; the user enables each store and grants its optional host access. Reason: least surprise and no install-time host sprawl.
- `docs/DECISIONS.md` entries for later phases are appended as they are made.
- Playwright smoke test cannot run in this VM (missing Chromium system libraries, no root). Marked MANUAL_VERIFY_NEEDED; scripts are in `tests/smoke/`.
- Epic slug resolution adds `urlSlug` as a last fallback because the live API returns `productSlug: "[]"` for the mystery offer.
- Epic mobile giveaways and 100% off sales extras are stored as settings only; they need signed-in store search and could not be verified live here.
- Steam free-license POST runs from the content script's isolated world. It is the same page origin with the same session cookies; injecting an inline MAIN-world script would be blocked by the store CSP.
- GOG live store state (Dec 2026) uses `sections.gog/v1/pages/...` keys with `body.sections[].sectionType` and a separate section payload key; the parser reads that shape and the documented `page.sections` shape. Live site wins.
- IndieGala daily wheel is not implemented; its toggle is stored but inert. Reason: opt-in flow needs a signed-in session that could not be verified here.
- The Luna GraphQL query text could not be captured live (needs a signed-in Prime session). `LUNA_FREE_GAMES_QUERY` follows Section 6.5 and is marked MANUAL_VERIFY_NEEDED; if the server rejects it, capture the real query from the signed-in claims page and paste it in `adapters/primegaming/api.ts`.
- Prime regional hosts: when Luna geo-redirects, the host is stored in `primeHost` and the request is refused with a clear message until the host is granted; the user re-toggles Prime Gaming after the redirect is detected. The popup does not yet show a dedicated "Allow regional host" button.
- Prime fallback tab check on Thursday/Friday is not implemented; the regular schedule covers Prime.
- Prime "no Prime membership" returns an empty list with loginState true and health OK; no tabs open.
- Steam review scores are fetched on each list run (no daily cache record); free-to-keep lists are short, so this stays polite.
- The live canary skips stores that answer 401/403/429 or a Cloudflare challenge instead of failing, per Section 8.
- Second-project layout: the project keeps its existing root folders (`config/`, `components/`, `core/`, `adapters/`) instead of a new `src/` tree. `config/brand.ts` and `config/links.ts` are the single source files the prompt calls `src/config/brand.ts` and `src/config/links.ts`.
- Brand banner and social preview text is rasterized with the Inter font from dev-only `@expo-google-fonts/inter` (OFL) because this VM has no system fonts. The font is not shipped in the extension.
