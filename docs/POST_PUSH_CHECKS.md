# Post-push checks

After you push `main` and the tag `v1.1.1`, run:

```bash
npm run post-push
```

The script uses only Node `fetch`. It needs no token, no login and no extra dependency. It prints one line per check:

- `PASS`: the check succeeded.
- `WARN`: an optional step is not done yet. The run still exits 0.
- `FAIL`: something must be fixed. The run exits 1.

Exit code 0 means no `FAIL` line. Warnings do not fail the run.

## Checks and what to do when one fails

| Check | What it requests | If it fails |
|---|---|---|
| repository page | `https://github.com/vivekmishra26/lootclaimer` | Create the repository, then push `main` (see `docs/PUBLISH_GUIDE.md`). Confirm the repository is public. |
| raw README.md on main | `raw.githubusercontent.com/.../main/README.md` | Push `main`. Confirm the default branch is `main`, not `master`. |
| raw LICENSE on main | `raw.githubusercontent.com/.../main/LICENSE` | Commit and push `LICENSE` on `main`. |
| PRIVACY.md URL used in store listings | `https://github.com/vivekmishra26/lootclaimer/blob/main/PRIVACY.md` | Keep `PRIVACY.md` at the repository root on `main`; do not rename or move it. |
| releases page | `https://github.com/vivekmishra26/lootclaimer/releases` | Push the tag `v1.1.1`. Releases exist only after the tag push. |
| latest release assets | GitHub API `/releases/latest` | Push the tag `v1.1.1`. Confirm the `release` workflow completed. If it failed, open the Actions tab. Check that Actions are enabled and that workflow permissions allow `contents: write` (Settings -> Actions -> General -> Workflow permissions). The release must list `lootclaimer-1.1.1-chrome.zip`, `lootclaimer-1.1.1-firefox.zip`, `lootclaimer-1.1.1-sources.zip` and `SHA256SUMS.txt`. |
| checks workflow run | GitHub API `/actions/workflows/checks.yml/runs?per_page=1` | A 404 or 403 means Actions are disabled or the workflow file is missing on `main`: open Settings -> Actions and allow Actions. "no runs found yet" means the first push is still running; wait and run again. A non-success conclusion means the latest run failed: open the Actions tab and read the log. |
| GitHub Pages site | `https://vivekmishra26.github.io/lootclaimer/` | `WARN` only. Enable Pages with source **GitHub Actions** under Settings -> Pages, then wait for the `pages` workflow. Run the workflow from the Actions tab if it did not start. |
| Buy Me a Coffee page | `https://buymeacoffee.com/vivek.mishra` | `WARN` only. Finish the creator page and publish it. If the page is not live when you release, set `SUPPORT.enabled = false` in `config/links.ts`, rebuild, and release a new patch version. |

## Notes

- The GitHub API allows unauthenticated requests at a low rate. If you get 403 from `api.github.com`, wait an hour and run again.
- The script is also tested with mocked responses: `node scripts/post-push-check.mjs --self-test`.
- GitHub Pages can answer 404 for a few minutes after the first deploy. Run the check again after the `pages` workflow finishes.
