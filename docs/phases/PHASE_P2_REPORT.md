# Phase P2 report: rewrite commit author

Date: 2026-12-20

## First attempt with the project script

```text
$ NEW_NAME="Vivek Mishra" NEW_EMAIL="vivekmishra4554@gmail.com" scripts/set-author.sh
You asked to amend the most recent commit, but doing so would make
it empty. You can repeat your command with --allow-empty, or you can
remove the commit entirely with "git reset HEAD^".
interactive rebase in progress; onto c1148b4
Last commands done (4 commands done):
   pick df58fce Initial cloud project # empty
   exec git commit --amend --no-edit --reset-author
script-exit=1
```

Cause: the first commit of `main` (`df58fce`, "Initial cloud project # empty") has an empty tree. `git commit --amend --no-edit --reset-author` refuses to amend an empty commit without `--allow-empty`. The script's rebase exec line is `git commit --amend --no-edit --reset-author` (`scripts/set-author.sh`).

I did not edit the tracked script, because this pass must not change tracked content (`main^{tree}` must stay equal, see P3). I aborted the partial rebase and did the same rewrite by hand with the one-flag fix, as the prompt's fallback allows:

```text
$ git rebase --abort
$ git config user.name "Vivek Mishra"
$ git config user.email "vivekmishra4554@gmail.com"
$ export GIT_AUTHOR_NAME="Vivek Mishra" GIT_AUTHOR_EMAIL="vivekmishra4554@gmail.com" \
         GIT_COMMITTER_NAME="Vivek Mishra" GIT_COMMITTER_EMAIL="vivekmishra4554@gmail.com"
$ GIT_SEQUENCE_EDITOR=true git rebase -r --root --empty=keep \
    --exec 'git commit --amend --no-edit --reset-author --allow-empty'
[detached HEAD 39f4249] A7: final phase report
 1 file changed, 69 insertions(+)
 create mode 100644 docs/phases/PHASE_A7_REPORT.md
Successfully rebased and updated refs/heads/main.
rebase-exit=0
$ git tag -d v1.1.1
Deleted tag 'v1.1.1' (was 65220bc)
$ git tag -a v1.1.1 -m "LootClaimer 1.1.1" HEAD
```

This touches only branch `main`. The branch `freebuff-base` and the Freebuff snapshot refs were not rewritten.

## Follow-up for the maintainer

`scripts/set-author.sh` still has the bug. Add `--allow-empty` to its `--exec` command if a repository ever has an empty root commit. It is no longer needed for this repository, because the rewrite is done.

## Exit Gate output

```text
$ git log --format='%an <%ae> | %cn <%ce>' | sort | uniq -c
     34 Vivek Mishra <vivekmishra4554@gmail.com> | Vivek Mishra <vivekmishra4554@gmail.com>
$ git cat-file -t v1.1.1
tag
$ git rev-parse 'v1.1.1^{commit}'
39f424939784dab1e5460a156cf93644b552f9b5
$ git rev-parse HEAD
39f424939784dab1e5460a156cf93644b552f9b5
$ git tag -n
v1.1.1          LootClaimer 1.1.1
$ git for-each-ref --format='%(refname)' | grep -E 'refs/(original|heads|tags)'
refs/heads/freebuff-base
refs/heads/main
refs/tags/v1.1.1
$ git grep -n "freebuff.local" $(git rev-list --all)
39f4249...:docs/PUBLISH_GUIDE.md:51: ... placeholder identity `Freebuff <buffly@freebuff.local>` ...
39f4249...:docs/phases/PHASE_A2_REPORT.md:41:     22 Freebuff <buffly@freebuff.local> | ...
39f4249...:docs/phases/PHASE_A2_REPORT.md:42:      2 Freebuff <cloud@freebuff.local> | ...
39f4249...:docs/phases/PHASE_A2_REPORT.md:45:Recommendation: the maintainer should run `scripts/set-author.sh` ...
```

- One identity line only, count 34. Good.
- Tag is annotated and points at HEAD. Good.
- No `refs/original/` refs exist. Good.
- The `freebuff.local` text appears only in documentation text (a guide line and the old A2 report), not in commit metadata and not in any extension, build or manifest file. The prompt says not to change docs wording in this pass, so I left those two files as they are. The commit metadata of all 34 commits now has no `freebuff.local`.

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| Rewrite all commits to the maintainer identity | Yes | `uniq -c` shows one line, 34 commits | Ran the script; it failed on the empty root commit; aborted and ran the same rebase with `--allow-empty` |
| Set local git identity for future commits | Yes | `git config user.name` and `user.email` | Set |
| Annotated tag `v1.1.1` at new HEAD | Yes | `git cat-file -t` prints `tag`; commit SHA equals HEAD | Deleted the old tag and recreated it on HEAD |
| No `refs/original` leftovers | Yes | `for-each-ref` shows only heads and the tag | None needed |
| Log script fix | Yes | Above, and the follow-up note | Script not edited (tree must not change) |
