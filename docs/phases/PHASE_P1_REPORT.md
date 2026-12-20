# Phase P1 report: preflight

Date: 2026-12-20

## What I ran

```text
$ git status --short
?? lootclaimer.bundle
$ cat .git
gitdir: /workspace/repo.git/worktrees/f6d762119e250dcffba3fbd2
$ git rev-parse --git-dir
/workspace/repo.git/worktrees/f6d762119e250dcffba3fbd2
$ git rev-parse --git-path info/exclude
/workspace/repo.git/info/exclude
```

The checkout is a linked worktree, and Git ignores the per-worktree `info/exclude`. The exclude file that Git reads is `/workspace/repo.git/info/exclude` (local only, not `.gitignore`). I added `lootclaimer.bundle` there:

```text
$ tail -1 /workspace/repo.git/info/exclude
lootclaimer.bundle
$ git check-ignore -v lootclaimer.bundle
/workspace/repo.git/info/exclude:7:lootclaimer.bundle    lootclaimer.bundle
$ git status --short
(status-lines=0)
```

## Preflight facts

```text
$ git branch --show-current
main
$ git tag -n
v1.1.1          LootClaimer 1.1.1
$ git log --format='%an <%ae> | %cn <%ce>' | sort | uniq -c
     32 Freebuff <buffly@freebuff.local> | Freebuff <buffly@freebuff.local>
      2 Freebuff <cloud@freebuff.local> | Freebuff <cloud@freebuff.local>
$ git rev-parse HEAD 'main^{tree}' > /tmp/before.txt && cat /tmp/before.txt
4d97c8a4f491d2d7a6ec3839195f58a3f4651af6
3362a5ab3ba4845a9b28213a6aa62dde194d4576
$ git remote -v
(no remotes)
$ git ls-remote https://github.com/vivekmishra26/lootclaimer.git 2>&1 | head -5
ls-remote-exit=0
$ gh auth status 2>&1 | head -10
/bin/bash: line 1: gh: command not found
gh-exit=127
$ git config --get credential.helper
helper-exit=1
```

Interpretation:

- `git ls-remote` printed nothing and exited 0, so the remote repository exists and is empty. Good.
- `gh` is not installed and no credential helper is set. The VM has no GitHub login.
- The tag `v1.1.1` is annotated (`git cat-file -t v1.1.1` prints `tag`) and points at the then-HEAD `4d97c8a`.
- Working tree clean, branch `main`, `/tmp/before.txt` saved.

## Exit Gate

Tree clean: yes. Branch `main`: yes. Tag `v1.1.1` present: yes. Remote state recorded: yes (exists, empty). `/tmp/before.txt` saved: yes. Gate passed.

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| `lootclaimer.bundle` untracked and excluded locally | Yes | `/workspace/repo.git/info/exclude:7`, `git check-ignore -v` | Added the pattern to the exclude file Git reads for this worktree |
| Working tree clean | Yes | `git status --short` prints nothing | Excluded the bundle |
| Branch `main`, tag `v1.1.1` only | Yes | `git branch --show-current`, `git tag -n` | None |
| Record remote, `gh`, credential helper | Yes | Output above: empty remote, no `gh`, no helper | Recorded |
| Save `/tmp/before.txt` | Yes | HEAD and `main^{tree}` two lines | Saved |
