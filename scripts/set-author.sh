#!/usr/bin/env bash
# Rewrites every commit in this repository to one author and committer identity.
# Run this only before the repository is pushed. Never run it on a repository other people cloned.
#
# Usage:
#   NEW_NAME="Your Name" NEW_EMAIL="123456+vivekmishra26@users.noreply.github.com" scripts/set-author.sh
#
# What it does:
#   1. Requires a clean working tree.
#   2. Records every tag and its commit subject.
#   3. Rewrites every commit from the root with the new author and committer identity.
#   4. Re-creates every tag on the rewritten commit with the same subject and message.
set -euo pipefail

: "${NEW_NAME:?Set NEW_NAME to the name you want on every commit}"
: "${NEW_EMAIL:?Set NEW_EMAIL to the email you want on every commit}"

if [ -n "$(git status --porcelain)" ]; then
  echo "[set-author] working tree is not clean. Commit or stash first." >&2
  exit 1
fi

export GIT_AUTHOR_NAME="$NEW_NAME"
export GIT_AUTHOR_EMAIL="$NEW_EMAIL"
export GIT_COMMITTER_NAME="$NEW_NAME"
export GIT_COMMITTER_EMAIL="$NEW_EMAIL"

TAGS_FILE="$(mktemp)"
trap 'rm -f "$TAGS_FILE"' EXIT
while IFS= read -r tag; do
  [ -z "$tag" ] && continue
  subject="$(git log -1 --format='%s' "$tag^{commit}")"
  type="$(git cat-file -t "$tag")"
  if [ "$type" = "tag" ]; then
    message="$(git for-each-ref --format='%(contents:subject)' "refs/tags/$tag")"
  else
    message=""
  fi
  printf '%s\t%s\t%s\n' "$tag" "$subject" "$message" >> "$TAGS_FILE"
done < <(git tag --list)

echo "[set-author] rewriting commits to $NEW_NAME <$NEW_EMAIL>"
git rebase -r --root --exec 'git commit --amend --no-edit --reset-author'

while IFS=$'\t' read -r tag subject message; do
  [ -z "$tag" ] && continue
  new_commit="$(git log --format='%H%x09%s' --all | awk -F '\t' -v s="$subject" '$2 == s { print $1; exit }')"
  if [ -z "$new_commit" ]; then
    echo "[set-author] could not find rewritten commit for tag $tag; re-create it by hand" >&2
    continue
  fi
  if [ -n "$message" ]; then
    git tag -f -a "$tag" -m "$message" "$new_commit" >/dev/null
  else
    git tag -f "$tag" "$new_commit" >/dev/null
  fi
  echo "[set-author] moved tag $tag -> $new_commit"
done < "$TAGS_FILE"

echo "[set-author] done. Check with: git log --format='%an <%ae> | %cn <%ce>' | sort | uniq -c"
echo "[set-author] If a remote already has the old history, do not push this rewrite without coordination."
