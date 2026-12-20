# Phase P3 report: prove only metadata changed

Date: 2026-12-20

## Tree hash

```text
before: 3362a5ab3ba4845a9b28213a6aa62dde194d4576   (from /tmp/before.txt, HEAD 4d97c8a)
after : 3362a5ab3ba4845a9b28213a6aa62dde194d4576   (HEAD 39f4249)
```

Equal. Good.

## Clean clone chain

```text
$ rm -rf /tmp/clean2 && GIT_CONFIG_GLOBAL=/tmp/safe-gitconfig git clone --no-local -q . /tmp/clean2 && cd /tmp/clean2
clone-exit=0
$ git log --oneline -1
39f4249 A7: final phase report
$ git tag
v1.1.1
$ { npm ci --no-audit --no-fund && npm run compile && npm test && npm run build && npm run build:firefox && node scripts/check-repo-health.mjs; } > /tmp/p3-chain.log 2>&1
chain-exit=0
 Test Files  24 passed (24)
      Tests  263 passed (263)
[check-repo-health] OK: 45 required files, 53 markdown files, 15 YAML files, 32 URLs checked
```

All steps exited 0. Test counts: 24 test files, 263 tests passed. The clone got branch `main` and tag `v1.1.1`; it also lists the unrelated `freebuff-base` branch, which is not pushed (the push in P4 names refs explicitly).

## Exit Gate

Tree hash equal before and after: yes. Clean-clone chain exits 0: yes. Gate passed.

## Self-Diff

| Requirement in this prompt | Done? | Evidence | Action taken |
|---|---|---|---|
| Compare `main^{tree}` with `/tmp/before.txt` | Yes | Both `3362a5ab...` | None needed |
| Clean clone builds and tests | Yes | `chain-exit=0`, 24 files, 263 tests | Ran |
| `check-repo-health.mjs` passes in clone | Yes | `OK: 45 required files, 53 markdown files, 15 YAML files, 32 URLs checked` | Ran |
