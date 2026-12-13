# WikiGems

**Every article is a card. There is only one.**

**Status:** not currently deployed. A Turso database named `wikigems` is available for development;
the previous Cloudflare deployment has been removed.
WikiGems is a fan-made, browser-based trading card game built from Wikipedia. Open a pack and
you get five real Wikipedia articles, each rendered as a unique card. There are no reprints and no
duplicate supplies: one article equals one card, globally.

Cards can be collected, used in quiz duels, and traded through the in-game exchange. Any unminted
card can also be minted as a [Metaplex Core](https://www.metaplex.com/core) NFT on Solana, at which
point the 1-of-1 lives in the player's own wallet rather than the game database.

The project is a Solana-native reimagining of the WikiGems loop: packs, album, duels, exchange,
and a rarity and stats system derived from the real Wikipedia page.

## Monorepo foundations

The existing frontend and worker remain at the root. New private workspaces hold
`apps/server` (TypeScript and Effect v4), `packages/contracts` (server contracts),
and `programs/wikigems` (Rust Solana program). The new server runs separately with
`bun run dev:server`; it is a foundation, not a replacement for the existing API.
See [architecture and local checks](docs/architecture.md) for boundaries,
implementation status, and Solana build instructions. Contributions go through
pull requests; see the [development workflow](docs/workflow.md).

## Current web app

The Solid frontend supports passkey login, Wikipedia article search, packs,
collections, card-for-card trades, fixed-price sales, and wallet claims.
Wallet setup happens when an action needs one. Auction and challenge screens
show preview content.

Run `bun run test:e2e` for account, navigation, search, and component checks.
Run `bun run test:market` for fixed-price sales and claims, or
`bun run test:trade` for card-for-card exchange. These browser checks use
disposable accounts and virtual passkeys.

## The game

- **Packs** — five unique articles per pack, one free pack every ten minutes, ten packs max.
- **Album** — every card is a 1-of-1 claim. The archive refuses to issue an article twice.
- **Rarity** — Common → Uncommon → Rare → Epic → Legendary → Mythic, based on real yearly pageviews.
- **Stats** — attack is driven by readership; defense is driven by the depth of the article.
- **Duels** — three questions generated from the descriptions of the cards in play.
- **Exchange** — list unminted cards and swap them with other collectors. Ownership moves instantly.
- **Wallet** — move a collected card to a passkey-protected wallet or an existing compatible wallet.

### Solana ownership model

A card starts as an in-game 1-of-1 claim. Minting is optional and non-custodial:

1. The player connects a Solana wallet and signs a message. The Worker verifies the Ed25519 signature
   and links the wallet address to the passkey account.
2. The browser builds a Metaplex Core `create` transaction with the card's metadata URI. The player's
   wallet signs and pays the devnet fee.
3. The browser sends the confirmed transaction signature to the Worker.
4. The Worker verifies the transaction through the Solana RPC, checks the asset address appears in
   the transaction, and records the mint address in Turso.
5. The card is marked **On-chain** and links to Solana Explorer.

The live build targets **Solana Devnet**. Minting requires a small amount of devnet SOL. If the
wallet has none, the UI links to the official faucet. In-game swaps remain available for unminted
cards, so the complete game is playable without a wallet.

## Stack

| Layer                     | Choice                                     |
| ------------------------- | ------------------------------------------ |
| Runtime / package manager | Bun (pinned by Nix)                        |
| UI                        | Solid 2 + DaisyUI 5 + TanStack Router (Solid) + Effect |
| Build                     | Vite 8 + Solid plugin + Tailwind CSS 4               |
| Domain / API composition  | Effect 4.0                                 |
| Auth                      | Better Auth 1.7 + `@better-auth/passkey`   |
| Solana                    | `@solana/web3.js`, Umi, Metaplex Core      |
| Database                  | Turso / libSQL through Kysely              |
| Hosting                   | Cloudflare Workers + Workers Static Assets |
| Toolchain pinning         | Nix                                        |

The domain layer uses Effect Schema for every client/server contract. API handlers are composed with
`Effect.gen`, and the Solana verifier and Turso operations are wrapped in typed Effects.

## Profile picture storage

Profile pictures are stored in the private R2 bucket `wikigems-avatars`, bound to the Worker
as `AVATARS`. Turso stores the object key and the profile image URL. Image bytes and content
type live in R2. The Worker checks the session before serving a picture.

Development uses the remote R2 bucket because the configured development database is hosted
in Turso. Run `wrangler login` if Cloudflare authentication is missing. The account tests
use disposable SQLite and a local R2 emulator with remote bindings explicitly disabled.
Run `bun run test:account` for storage tests and the passkey browser flow.

Uploads use immutable keys. A pending cleanup record is written before the R2 upload; the
profile reference is published only after the object is stored. Replacements and account
deletion queue old objects in the same database transaction. Cleanup runs after changes and
through a Worker cron every 15 minutes. Failed deletions retain their records for retry;
interrupted uploads become eligible after one hour. R2 and Turso are separate systems. A failed
request can leave cleanup pending, and a lost SQL commit response can leave an update committed.
Reload the Account page to read the current profile state after an error.

Migration `003_r2_avatars.sql` clears existing profile pictures and removes the old base64,
MIME, and version columns. Usernames and X.com links are preserved. The earlier migration is
retained as history, and there is no fallback to database image storage.

## Run locally

### 1. Activate the pinned environment

Install Nix with `nix-command` and `flakes` enabled. From the repository root on Apple Silicon or Linux (x86-64 or ARM64), run

```sh
nix develop
bun install --frozen-lockfile
```

The first shell downloads the compiler and browser and builds the Solana Cargo plugin.
For subsequent sessions, run `nix develop` or use `nix develop -c bun run dev:local`.
If you use direnv, `direnv allow` activates the flake when you enter the repository.

The flake pins Bun, Node, Git, TypeScript, Oxfmt, Oxlint, Lefthook, Gitleaks,
Turso, Wrangler, envchain, SOPS, age, the browser for Playwright, Rust and the
Solana toolchain. Bun and Cargo resolve application libraries and build plugins
from `bun.lock` and `Cargo.lock`. Tests import Wrangler's JavaScript API from
the workspace. Development servers use the Nix Wrangler executable.

Git hooks and GitHub Actions use the smaller `nix build .#ci --no-link` toolset.
After the initial install, commits can run outside the shell if Git can find Nix.

### 2. Put your local settings in Keychain

Skip this step for `dev:local`. The Nix shell includes envchain for macOS Keychain access.

If you have the existing plaintext `.env`, import it without printing its contents:

```sh
bun run secrets:import
bun run secrets:check
```

The import leaves `.env` untouched. You can delete that file yourself after checking the app.
For manual setup, changing a secret, and where the values live, follow [the envchain tutorial](docs/envchain.md).

### 3. Start the game

#### Option A: Self-contained local stack (recommended for local web testing)

```sh
bun run dev:local
```

This starts everything locally under `.data/` with no Cloudflare login, Resend key, or external Solana validator required:

- **Local LiteSVM Solana RPC** on `:8899` running the real compiled `wikigems_program.so` and `mpl_core.so`, with an initialized program `Config`, funded sponsor, treasury ATA, and persistent state
- **Local Turso / libSQL** on `:8080` with migrations applied automatically
- **Local Wrangler Worker** on `:8787` using local R2 storage and printing 6-digit email verification OTP codes directly in the terminal
- **Vite dev server** on `:5173` proxying `/api` and `/g` to the Worker

Open **[http://localhost:5173](http://localhost:5173)**. Use `localhost`, not `127.0.0.1`, so WebAuthn passkeys bind to the RP ID.

To fund any player's embedded or connected wallet with test USDC while `dev:local` is running:

```sh
bun run dev:faucet <wallet-address> 25
```

To wipe local DB, R2, and chain state and start fresh, run `bun run dev:local:reset`.

#### Option B: Configured Keychain / hosted Turso & Devnet

```sh
bun run dev
```

This command loads settings from the `wikigems-dev-bundle` Keychain namespace, uses the configured database, applies
migrations, starts Wrangler on `:8787`, and starts Vite on `:5173` with `/api` proxied to the Worker.
With the local database URL `http://127.0.0.1:8080`, it also starts a local Turso server on `:8080` and runs Wrangler with local R2.

The game is fully testable without a wallet. The first account is created passkey-first. A virtual
authenticator works in Chrome DevTools → **WebAuthn**, or via the included Playwright tests.

### 4. Test purchases and wallet claims

Use `bun run dev:local` + `bun run dev:faucet` to test fixed-price USDC listings, purchases, and on-chain Metaplex Core claims interactively in the browser.
Use `bun run test:market` to run the automated browser flow with a local RPC fixture.
Use `bun run test:chain:integration` to execute the Worker's purchase and
claim messages in LiteSVM. See [architecture](docs/architecture.md) for
the Worker settings and which parts each test covers.

### Useful commands

```sh
bun run dev:local       # self-contained local Turso + local R2 + LiteSVM Solana + Vite
bun run dev:local:reset # wipe .data/ local state and start fresh
bun run dev:faucet <wallet> [dollars] # credit test USDC on the local LiteSVM chain
bun run dev             # configured Turso (or local server) + Wrangler + Vite
bun run dev:db          # local Turso only
bun run dev:worker      # Worker only
bun run dev:web         # Vite only
bun run db:migrate     # load Keychain settings and apply migrations
bun run db:generate    # emit a fresh Better Auth schema migration for review
bun run secrets:import # copy existing .env settings into Keychain, leaving the file alone
bun run secrets:check  # check Keychain settings without printing values
bun run secrets:set TURSO_AUTH_TOKEN # change one setting with hidden input
bun run typecheck
bun run build
bun run test:e2e       # passkey + pack + album smoke test
```

## Install as an app

Production builds include a web app manifest, 192/512px icons (including a maskable icon),
Apple touch metadata, and a service worker. An install offer appears on arrival. When the
browser exposes its installation API, **Install app** opens the native dialog from your tap.
The site also leaves the browser's automatic install promotion enabled.

Browsers control when that native dialog is available: HTTPS and installability criteria
are required, and Chrome also applies engagement rules. A site cannot force the native dialog
on first load or skip the user's confirmation. **How to install** provides browser-specific
instructions while the native option is unavailable, including Share → Add to Home Screen
on iPhone/iPad and File → Add to Dock in Safari on Mac. Account keeps an installation action
available after the arrival offer is dismissed. Dismissal lasts for the current tab session;
installed app windows hide the offer. A local installation hint is cleared when the browser
reports a new install opportunity after uninstalling.

The installed app launches `/play`: signed-in users enter the game, and signed-out users go
to `/login`. Signed-in visits to `/` and `/login` also open `/play`.

After the first online visit, the app shell can load offline. Signing in, syncing cards,
trading, and minting require a connection. Authentication, game data, and wallet requests
are never stored in the service worker cache. New versions activate after existing app windows close.

The service worker and installation UI are enabled in production builds. Vite development
stays free of cached bundles. For local testing, run `bun run build` then `bun run preview`;
localhost is a secure-context exception. Public hosting must use HTTPS and serve `sw.js`,
`manifest.webmanifest`, and the icon files from this origin. Cloudflare's existing asset
configuration serves those files and the security/cache headers in `apps/web/public/_headers`.

Run `bun run test:pwa` for a disposable, non-incognito Chrome profile checking real browser
installability diagnostics, the active worker, offline shell and cache boundaries. Install
button choices are simulated at the browser API boundary; the checks do not install an OS
application or prove browser promotion timing on a deployed domain.

## Configuration

Local server settings share one password-protected Keychain item in the `wikigems-dev-bundle`
envchain namespace. A launch reads that item once, so macOS asks once for the whole service. Development and database
commands load them from Keychain and stop if required values are missing. They do not decrypt,
create, or update `.env`. The launcher discards inherited project settings before asking envchain
for them, so an old `.env` cannot supply missing credentials.

Wrangler receives only the declared secret names and configured variables from the process
environment. The dev commands pass an empty env file to ignore both `.env` and `.dev.vars`.
Vite reads public `VITE_` settings.
Never give a secret the `VITE_` prefix. See [the envchain tutorial](docs/envchain.md).

The previous SOPS ciphertext, recipient configuration, and Nix modules remain as a recovery
snapshot. Local startup no longer uses them. Changing Keychain values does not update that snapshot.
Production secrets still need to be configured in Cloudflare.

| Variable             | Purpose                                                             |
| -------------------- | ------------------------------------------------------------------- |
| `TURSO_DATABASE_URL` | `http://127.0.0.1:8080` locally, `libsql://…` in production         |
| `TURSO_AUTH_TOKEN`   | Turso token; empty locally                                          |
| `BETTER_AUTH_SECRET` | Session/HMAC secret; at least 32 random bytes in production         |
| `BETTER_AUTH_URL`    | Optional auth base URL; derived from the request when omitted       |
| `PASSKEY_RP_ID`      | Optional WebAuthn RP ID; derived from the request host when omitted |
| `PASSKEY_ORIGIN`     | Optional pinned WebAuthn origin                                     |
| `SOLANA_RPC_URL`     | Worker-side RPC used for purchases, claims, and balances                    |
| `SOLANA_CLUSTER`     | `devnet`, `localnet`, or `mainnet-beta`, used for explorer links    |

The optional `VITE_DOLLARS_ONRAMP_ENABLED=true` build flag exposes a disabled
card or Apple Pay control. No payment provider is configured.

## Database

The migrations are plain SQL and tracked exactly once in a private migration ledger table:

- `migrations/000_better_auth.sql` — user, session, account, verification, passkey
- `migrations/001_game.sql` — profiles, packs, cards, trades

Important invariants:

- `cards.articleId` is `UNIQUE`. This is the database-level guarantee that one Wikipedia article is
  only ever one card.
- Minted cards are locked from in-game trading; their ownership is now a wallet concern.
- Pack stock and refill timing live on the user profile and are updated transactionally with a pack.
- Trade settlement swaps both `cards.ownerUserId` values in one transaction.

### Provision production Turso

```sh
turso auth login
turso db create wikigems

TURSO_URL="$(turso db show wikigems --url)"
TURSO_TOKEN="$(turso db tokens create wikigems)"

# Use the raw script for an explicitly supplied production environment;
# db:migrate deliberately reloads the Keychain development credentials.
TURSO_DATABASE_URL="$TURSO_URL" TURSO_AUTH_TOKEN="$TURSO_TOKEN" bun run scripts/migrate.ts
```

## Deployment notes (for future releases)

```sh
nix develop
wrangler login

wrangler secret put TURSO_DATABASE_URL --name wikigems
wrangler secret put TURSO_AUTH_TOKEN --name wikigems
wrangler secret put BETTER_AUTH_SECRET --name wikigems

bun run deploy
```

`wrangler.jsonc` sets the devnet RPC and cluster as public Worker variables. The Worker serves
`dist/client`, routes `/api/*` first, and falls back to the SPA for client routes. Auth origin and
RP ID are derived from the incoming request, so passkeys work immediately on the generated
`workers.dev` hostname. Set `BETTER_AUTH_URL` and `PASSKEY_RP_ID` explicitly for a custom domain.

The Content Security Policy allows Wikimedia images and the Solana devnet RPC while keeping scripts,
fonts, and API calls same-origin.

## Card generation

`packages/domain/featured.ts` contains 40 hand-picked Wikipedia articles with real yearly pageview counts,
fetched from the Wikipedia REST and pageview APIs. Packs draw mostly from this set plus random live
Wikipedia articles. `packages/domain/card-engine.ts` derives rarity, attack, defense, and category.

Regenerate the featured set with:

```sh
bun run scripts/fetch-featured.ts
```

Article text is available under CC BY-SA 4.0. Card images come from Wikimedia Commons. WikiGems is
an independent fan project and is not affiliated with the Wikimedia Foundation.

## Project map

```
apps/web/              Solid frontend and PWA assets
apps/server/           Effect server scaffold
apps/demo-web/         Three.js visualization
apps/demo-server/      Simulation HTTP and WebSocket API
packages/simulation/   Rust world model and LiteSVM execution
packages/domain/       Game rules and shared schemas
packages/client/       Effect API client
packages/contracts/    Server contracts
programs/wikigems/     Anchor program
worker/                Production game API and Solana adapters
migrations/            Better Auth and game schema
scripts/               Development commands, migrations and browser tests
```

## Frontend architecture

The Solid web app shares domain rules and its validated, Effect-based API client with any future native app. Read [the architecture and native integration guide](docs/frontend-architecture.md) for package ownership, usage and validation. Run `bun run check:architecture` to check these boundaries.

## Component credits

Monetary displays use the [Animated counter from Rare UI](https://rareui.com/components/animatedcounter), by Swami Malode. Its license and attribution terms are preserved in [third-party/rare-ui/LICENSE](third-party/rare-ui/LICENSE).

Optional email verification uses the [OTP input from Rare UI](https://rareui.com/components/otpinput), under the same credited license.

Action notifications use the [Toast component from Rare UI](https://rareui.com/components/toast), under the same credited license.

## 3D demo

Run `bun run demo` for the Vite renderer and Rust API, or `bun run demo:prod`
to serve both on port 4000. The production game has no dependency on either.
Run `bun run demo:contract` after changing the Rust payloads and commit the
generated TypeScript file. Check it with `bun run demo:contract --check`.

### Separate deployment

- Build the renderer with `VITE_DEMO_API_ORIGIN=https://demo-api.example.com bun run demo:build:web`.
  Publish `apps/demo-web/dist` to a static host. Omit the origin for same-origin
  HTTP and WebSocket requests. A reverse proxy must forward `/api/*` and upgrade `/ws`.
- Run `bun run demo:build:server` on the target platform. Copy `dist/demo-server`
  with its executable permissions to a compatible host and run `./start` there.
  The bundle includes both Solana binaries. The server defaults to 127.0.0.1
  and port 4000. Set `DEMO_HOST` and `DEMO_PORT` to change the bind address.
  Set `DEMO_STATIC_DIR` to an absolute path to the renderer bundle for combined hosting.
- The demo API allows visitors to control the shared simulation without authentication.
  Keep it behind an access-controlled proxy for private demos. Use a single instance
  per world, since state lives in memory and resets on restart.
