# Publish a testing release

Use a clean Git checkout of the reviewed commit on `main`. Keep builds and archives out of Git. The release workflow creates the source archive from the tagged commit.

## Prepare

1. Confirm the version in `package.json`, lockfile and `config/brand.ts`. Update the matching changelog section and README asset links.
2. Follow [Building](BUILDING.md). Run the checks below and review any permission changes.
3. Review [store evidence](STATUS.md). Mark releases with incomplete live verification as prereleases.

```bash
npm ci
npm run release
node scripts/verify-release.mjs
node scripts/check-repo-health.mjs
npm run check:site
npm run check:workflows
```

## Publish the reviewed commit

Confirm that the working tree is clean, HEAD matches the intended remote commit and the version tag is unused. Never move an existing public tag.

```bash
version=$(node -p "require('./package.json').version")
git tag -a "v$version" -m "LootClaimer $version testing release"
git push origin "refs/tags/v$version"
```

The [release workflow](../.github/workflows/release.yml) builds the browser packages, verifies them and publishes the testing release with the changelog notes. Check the exact tag and [verify downloads](POST_PUSH_CHECKS.md). Store submissions are separate and require [manual review](MANUAL_QA.md).

## Repository maintenance

Keep the issue labels aligned with the adapter names. Configure GitHub Pages to deploy from Actions if the landing page is enabled. Use the approved store URLs in `site/stores.json` only after publication.

## Issue labels

The canary workflow opens issues with the label `store-changed`; that label must exist. Create the labels from `.github/labels.yml` with `gh`:

```bash
gh label create problem-report --color d93f0b --description "A problem report from the extension health dialog"
gh label create store-changed --color fbca04 --description "A store page or API changed and a parser needs an update"
gh label create "store:epic" --color 1d76db --description "Epic Games Store adapter"
gh label create "store:steam" --color 1d76db --description "Steam adapter"
gh label create "store:gog" --color 1d76db --description "GOG adapter"
gh label create "store:indiegala" --color 1d76db --description "Indiegala adapter"
gh label create "store:prime" --color 1d76db --description "Prime Gaming adapter"
gh label create "store:itch" --color 1d76db --description "itch.io adapter"
gh label create "good first issue" --color 7057ff --description "Good for a first contribution"
gh label create "help wanted" --color 008672 --description "Extra help welcome"
gh label create enhancement --color a2eeef --description "New feature or request"
```

Without `gh`, create the same labels under Issues -> Labels -> New label.
