## Summary

What changed and why. Link related issues with "Closes #123".

## Type

- [ ] Bug fix
- [ ] New store adapter
- [ ] Popup or UI change
- [ ] Documentation
- [ ] CI, tooling or release

## Tests run

- [ ] `npm run compile`
- [ ] `npm test`
- [ ] `npm run build` and `npm run build:firefox`
- [ ] `node scripts/diff-manifest.mjs` (when the manifest changed)
- [ ] `npm run canary` (when a store parser changed)

## Adapter checklist (new or changed store only)

- [ ] Adapter lives in `adapters/<store>/` and is listed in `core/registry.ts`
- [ ] Store host is in an optional permission group in `core/accessGroups.ts` (never install-time)
- [ ] Listing parser tested against a dated fixture in `tests/fixtures/<store>/`
- [ ] Signed-in claim status updated honestly in `docs/MANUAL_QA.md` and `docs/STATUS.md`

## Safety checklist

- [ ] No new install-time host permissions and no new permissions of any kind
- [ ] No credentials, cookies, tokens or payment data read, stored or sent
- [ ] No captcha solving or bypass
- [ ] No tracking, analytics or remote code
- [ ] No paid button is ever clicked
