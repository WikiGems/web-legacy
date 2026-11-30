# Infrastructure (Alchemy + Effect)

Cloud and GitHub infrastructure is defined as TypeScript + Effect stacks in [`infra/`](../infra/package.json):

- [`infra/alchemy.run.ts`](../infra/alchemy.run.ts) — Cloudflare Worker + static assets, R2 avatars bucket, and Turso database/token (stage invariants live in [`infra/src/stage.ts`](../infra/src/stage.ts)).
- [`infra/github.run.ts`](../infra/github.run.ts) — GitHub repo settings, `protect-main` & `protect-release-tags` rulesets, and `preview`/`production` environments (applied locally with `bun run infra:github:deploy` when edited).

State lives in Cloudflare's encrypted State Store (`wikigems-alchemy-state`). Set `ALCHEMY_STATE_STORE=local` for offline sandboxing.

## Decisions & operational invariants

- **Ephemeral per-PR Turso DBs**: Each PR deploys its own isolated `pr-<N>` stack (Worker, R2 bucket, Turso DB) and destroys it on PR close so concurrent schema changes and test data never collide.
- **Immutable tagged releases + rollbacks**: Production deploys only from SemVer `v*` tags on `origin/main` ([`release.yml`](../.github/workflows/release.yml)). Failed post-deploy smoke checks auto-roll back to the previous Worker version; manual rollbacks run via **Actions → Production Rollback** ([`rollback.yml`](../.github/workflows/rollback.yml)).
- **Expand-and-contract migrations**: Worker rollbacks do not revert SQL. Keep `migrations/*.sql` forward-only and backward-compatible with the previous live release (add first, drop obsolete columns in a later release).

## GitHub Environments bootstrap

Add scoped credentials under **Settings → Environments** (`preview` and `production` already exist):

### `preview`
- **Required secrets:** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `TURSO_API_TOKEN`, `BETTER_AUTH_SECRET`
- **Optional secrets:** `RESEND_API_KEY`, `SPONSOR_SECRET_KEY`, `MINT_AUTHORITY_SECRET_KEY`
- **Variables:** `TURSO_ORG` (required), `TURSO_GROUP`, `TREASURY_WALLET`, `EMAIL_FROM`

### `production`
Same credentials as `preview` using **production-scoped tokens**, plus optional variables:
`WIKIGEMS_CUSTOM_DOMAIN`, `PUBLIC_ORIGIN`, `BETTER_AUTH_URL`, `PASSKEY_RP_ID`, `PASSKEY_ORIGIN`, `TRUSTED_ORIGINS`, `SOLANA_CLUSTER`, `SOLANA_RPC_URL`, `WIKIGEMS_PROGRAM_ID`, `USDC_MINT`.

## First-time adoption

If Cloudflare or Turso already has existing `wikigems` / `wikigems-avatars` resources, pass `--adopt` on the initial deploy:

```sh
bun run --cwd infra alchemy state bootstrap --backend cloudflare --name wikigems-alchemy-state
bun run infra:github:deploy -- --stage main --adopt

bun run build
bun run infra:deploy -- --stage prod --adopt
bun run db:migrate:stage -- --stage=prod
```
