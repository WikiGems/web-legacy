# Development workflow

`main` is protected; every change arrives via a pull request that passes `CI`.
See [`infrastructure.md`](infrastructure.md) for Alchemy IaC, environment secrets,
and rollback notes.

## Day-to-day loop

```sh
git switch -c <topic>          # branch off main
# ...work, commit...
git push -u origin <topic>     # pre-push hook runs checks
gh pr create                   # CI + ephemeral PR preview run; merge when green
git switch main && git pull    # post-merge hook prunes merged local branches
```

## Local checks & hooks

`bun run check` runs formatting (`oxfmt`), linting (`oxlint`), typechecking
(root + workspaces including `@wikigems/infra`), and Vitest (`bun --bun vitest`
— always use `bun run test`, not bare `vitest`, because tests use `bun:*` APIs).

Lefthook ([`lefthook.yml`](../lefthook.yml)) installs on `bun install`:
- **pre-commit**: formats/lints staged files, typechecks, runs related tests.
- **pre-push**: runs full checks and blocks direct pushes to `main`.
- **post-merge**: prunes merged & squash-merged local branches after pulling `main`.

Skip once with `LEFTHOOK=0 git commit ...`. The Rust/Solana program
(`check:program`, `test:program`) requires the Solana SBF toolchain and stays local.

## Branch garbage collection

GitHub auto-deletes remote branches on PR merge (`delete_branch_on_merge`).
Locally, because `main` uses squash merges, plain `git branch --merged` misses
squash-merged branches — use `bun run git:prune:dry` or `bun run git:prune`
(also triggered automatically by the `post-merge` hook).

## Cutting a production release & rolling back

```sh
git switch main && git pull
bun run release:tag v0.2.0 --push
```

This creates and pushes an annotated SemVer tag at `origin/main`, triggering
[`.github/workflows/release.yml`](../.github/workflows/release.yml).

To roll back an incident, run **GitHub → Actions → Production Rollback**
([`rollback.yml`](../.github/workflows/rollback.yml)) with `mode: instant`
(switches Cloudflare traffic back to the previous Worker version in seconds) or
`mode: redeploy-tag` with a previous `vX.Y.Z` tag.
