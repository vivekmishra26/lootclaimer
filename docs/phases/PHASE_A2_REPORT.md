# Phase A2 report: repository hygiene and secrets scan

Date: 2026-12-20

## What changed

- Added `.env` and `.env.*` to `.gitignore`.
- Marked all `scripts/*.mjs`, `scripts/set-author.sh` and `tests/smoke/popup-smoke.mjs` executable in the git index (`100755`).
- Renamed the branch to `main` (`git branch -M main`).
- Added `scripts/set-author.sh`, which rewrites every commit to `NEW_NAME` / `NEW_EMAIL` and moves the local tag `v1.1.0` to the rewritten commit. It was **not** executed.
- Added the commit identity section to `docs/PUBLISH_GUIDE.md` with the GitHub no-reply address rule.

## Findings

### Tracked files and sizes

- Tracked files: 246 before this phase's new files.
- Largest tracked files (kB): `tests/fixtures/gog/home-2026-12-20.html` 1194, `tests/fixtures/steam/search-free-2026-12-20.html` 592, `tests/fixtures/steam/app-24010-2026-12-20.html` 481, `package-lock.json` 290, `tests/fixtures/itch/free-2026-12-20.html` 95, `site/assets/social-preview.png` 95, `assets/brand/social-preview.png` 95, `assets/brand/banner.png` 84. Nothing is over 2 MB.
- `git ls-files | grep -E '(^dist/|^\.output/|node_modules/|\.zip$|\.env|^test-results/|^\.wxt/)'` returns nothing (exit 1).

### Secrets scan (regex, no network)

Patterns: `ghp_|github_pat_|AKIA|AIza|sk-[A-Za-z0-9]{20,}|-----BEGIN (RSA|EC|OPENSSH|PRIVATE)|password\s*[:=]|api[_-]?key\s*[:=]|token\s*[:=]`.

| Scope | Hit | Classification |
|---|---|---|
| Tracked files | `.github/workflows/labeler.yml`: `repo-token: ${{ secrets.GITHUB_TOKEN }}` | False positive: workflow token reference, no value |
| Tracked files | `.github/workflows/pages.yml`, `release.yml`: `id-token: write` | False positive: permission key |
| Tracked files | `adapters/indiegala/claim.content.ts`: `csrftoken=([^;]+)` | False positive: cookie name regex, not a credential |
| Tracked files | `scripts/check-repo-health.mjs`: `ghp_` and `AKIA` regex literals | False positive: secret-detector patterns |
| Tracked files | `tests/unit/problemReport.test.ts`: fake `ghp_1234...`, `password: hunter2`, `token=zzz` | False positive: scrubbing test inputs |
| Tracked files | `tests/fixtures/gog/home-2026-12-20.html`: `password=` | False positive: public GOG page markup |
| Tracked files | `tests/fixtures/indiegala/freebies-2026-12-20.html`: `csrfmiddlewaretoken` JS variable | False positive: public page script |
| Full history (`git log -p --all`) | Same fake strings and regex literals above | False positive: no real credential exists in history |

Real secrets found: **0**. History rewrite was not needed.

### Commit identities found

```text
     22 Freebuff <buffly@freebuff.local> | Freebuff <buffly@freebuff.local>
      2 Freebuff <cloud@freebuff.local> | Freebuff <cloud@freebuff.local>
```

Recommendation: the maintainer should run `scripts/set-author.sh` before the first push, or set `git config user.name` / `user.email` at minimum. The placeholder `freebuff.local` domain should not appear in public history.

### Line endings and modes

`git ls-files --eol` shows LF worktree files under `attr/text=auto eol=lf`; binary files are marked `-text` in `.gitattributes`. Scripts are tracked as `100755`.

## Exit Gate output

```text
$ git status --short
(clean after commit)
$ git branch --show-current
main
$ git ls-files | grep -E '(^dist/|^\.output/|node_modules/|\.zip$|\.env)'
(no output, exit 1)
$ node scripts/check-claims.mjs
[check-claims] OK: 69 files scanned for verified/works claims; 1 adapter bullets checked against git history, 11 context bullets logged
$ node scripts/check-repo-health.mjs
[check-repo-health] OK: 45 required files, 46 markdown files, 15 YAML files, 29 URLs checked
```

## Self-Diff

| Requirement in this prompt | Done? | Evidence (file:line / command output) | Action taken |
|---|---|---|---|
| List tracked files and 30 largest; nothing over 2 MB | Yes | Sizes above; largest 1194 kB | Checked, nothing to remove |
| No zips, dist, output, node_modules, .env tracked | Yes | grep exit 1 | Added `.env*` to `.gitignore` |
| Secrets scan tracked files and full history | Yes | Table above; 0 real hits | Classified all hits |
| Commit identity audit | Yes | 2 identities listed | Logged; no rewrite |
| Add `scripts/set-author.sh`, documented, not executed | Yes | `scripts/set-author.sh` mode 100755 | Created |
| Document no-reply address in PUBLISH_GUIDE | Yes | `docs/PUBLISH_GUIDE.md` section 7 | Added |
| Executable bits and LF line endings | Yes | `git ls-files -s scripts` shows 100755 | Set modes |
| Branch is `main` | Yes | `git branch --show-current` = main | Renamed |
