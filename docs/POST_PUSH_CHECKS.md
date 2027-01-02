# Verify a testing release

Run `npm run post-push` from the checkout for the released version. The script checks public URLs without credentials. It looks up the exact version tag to include prereleases even when no stable release exists.

| Check | If it fails |
| --- | --- |
| Repository, README, license or privacy | Check the default branch, public visibility and GitHub availability. |
| Tagged release | Compare the tag with the version in `package.json`. Inspect the [release workflow](https://github.com/vivekmishra26/lootclaimer/actions/workflows/release.yml) for build or upload failures. |
| Missing assets | Confirm the Chrome, Firefox and source ZIPs and `SHA256SUMS.txt` are attached to the same release. GitHub's automatic source downloads are separate. |
| Checks workflow | Open the [checks log](https://github.com/vivekmishra26/lootclaimer/actions/workflows/checks.yml) for the published commit. Distinguish a live store timeout from a code failure. |
| Pages or support warning | Check the deployment or external profile separately. Warnings alone do not fail the script. |

Download the four assets into an empty directory and run `sha256sum -c SHA256SUMS.txt`. Compare the manifest versions with the tag. Follow the [manual test guide](MANUAL_QA.md) before promoting a testing build.
