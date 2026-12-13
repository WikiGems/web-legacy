/**
 * Self-contained local web development stack (no cloud accounts or external
 * validator required):
 *   1. Local LiteSVM Solana RPC on :8899 running wikigems_program.so + mpl_core.so
 *   2. Local Turso/libSQL server on :8080 (.data/wikigems.db) + migrations
 *   3. Local Wrangler Worker on :8787 with local R2 (.data/local-r2) and dev OTP logs
 *   4. Vite dev server on :5173 proxying /api and /g to the Worker
 *
 * Pass `--reset` to wipe local DB, R2, and chain state and start fresh.
 */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { DEFAULT_LOCAL_RPC_PORT, startLocalChain } from "./local-chain";

const reset = process.argv.includes("--reset");
const rpcPort = Number(process.env.LOCAL_RPC_PORT ?? DEFAULT_LOCAL_RPC_PORT);
const children: Bun.Subprocess[] = [];
let shuttingDown = false;
let stopChain: (() => void) | undefined;

function start(
  command: string[],
  label: string,
  env: Record<string, string | undefined>,
) {
  const child = Bun.spawn(command, {
    stdout: "inherit",
    stderr: "inherit",
    env,
  });
  children.push(child);
  child.exited.then((code) => {
    if (!shuttingDown) {
      console.error(`\n[${label}] exited with code ${code}`);
      shutdown(code || 1);
    }
  });
  return child;
}

async function runStep(
  command: string[],
  label: string,
  env: Record<string, string | undefined> = { ...process.env },
) {
  const proc = Bun.spawn(command, {
    stdout: "inherit",
    stderr: "inherit",
    env,
  });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${label} failed (exit ${code}).`);
}

async function healthy(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1200) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitFor(url: string, label: string, attempts = 120) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await healthy(url)) return;
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopChain?.();
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      // already gone
    }
  }
  setTimeout(() => process.exit(code), 150);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

try {
  if (reset) {
    console.log("→ resetting local .data state (DB, R2, Solana chain)");
    for (const target of [
      ".data/wikigems.db",
      ".data/wikigems.db-wal",
      ".data/wikigems.db-shm",
      ".data/local-r2",
      ".data/local-chain",
    ]) {
      rmSync(target, { recursive: true, force: true });
    }
  }

  if (!existsSync("programs/wikigems/tests/fixtures/mpl_core.so")) {
    console.log("→ fetching pinned Metaplex Core fixture");
    await runStep(
      ["bun", "--no-env-file", "scripts/fetch-test-programs.ts"],
      "Metaplex Core fixture download",
    );
  }

  if (!existsSync("target/deploy/wikigems_program.so")) {
    console.log("→ building wikigems Solana program");
    await runStep(["bun", "run", "build:program"], "Solana program build");
  }

  console.log(`→ starting local LiteSVM Solana RPC on :${rpcPort}`);
  const chain = await startLocalChain({ port: rpcPort, reset });
  stopChain = () => void chain.server.stop(true);
  const { meta } = chain;

  const databaseURL = "http://127.0.0.1:8080";
  if (await healthy(`${databaseURL}/health`)) {
    console.log("→ local Turso already running on :8080");
  } else {
    console.log("→ starting local Turso on :8080");
    mkdirSync(".data", { recursive: true });
    start(
      ["turso", "dev", "--db-file", ".data/wikigems.db", "--port", "8080"],
      "turso",
      { ...process.env },
    );
    await waitFor(`${databaseURL}/health`, "local Turso");
  }

  const localEnv: Record<string, string | undefined> = {
    ...process.env,
    TURSO_DATABASE_URL: databaseURL,
    TURSO_AUTH_TOKEN: "",
    BETTER_AUTH_SECRET: meta.authSecret,
    BETTER_AUTH_URL: "http://localhost:5173",
    PASSKEY_RP_ID: "localhost",
    PASSKEY_ORIGIN: "http://localhost:5173",
    TRUSTED_ORIGINS: "http://localhost:5173",
    SOLANA_RPC_URL: chain.server.url.href,
    SOLANA_CLUSTER: "localnet",
    SPONSOR_SECRET_KEY: meta.sponsorSecret,
    MINT_AUTHORITY_SECRET_KEY: meta.mintAuthoritySecret,
    WIKIGEMS_PROGRAM_ID: meta.programId,
    USDC_MINT: meta.usdcMint,
    TREASURY_WALLET: meta.treasuryWallet,
    MARKET_FEE_BPS: "250",
    CLAIM_PRICE_USDC_MINOR: "250000",
    FREE_CLAIMS_PER_USER: "1",
    PUBLIC_ORIGIN: "http://localhost:5173",
    RESEND_API_KEY: "",
    EMAIL_FROM: "",
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "true",
  };

  console.log("→ applying database migrations");
  await runStep(
    ["bun", "--no-env-file", "scripts/migrate.ts"],
    "Database migration",
    localEnv,
  );

  if (!existsSync("dist/client/index.html")) {
    console.log("→ building the frontend for Wrangler assets");
    await runStep(
      ["bun", "--no-env-file", "run", "build"],
      "Frontend build",
      localEnv,
    );
  }

  console.log("→ starting Worker on :8787 (local R2 + local LiteSVM chain)");
  start(
    [
      process.env.WIKIGEMS_WRANGLER ?? "wrangler",
      "dev",
      "--local",
      "--persist-to",
      ".data/local-r2",
      "--port",
      "8787",
      "--env-file",
      "/dev/null",
      "--var",
      `SOLANA_RPC_URL:${chain.server.url.href}`,
      "--var",
      "SOLANA_CLUSTER:localnet",
      "--var",
      `WIKIGEMS_PROGRAM_ID:${meta.programId}`,
      "--var",
      `USDC_MINT:${meta.usdcMint}`,
      "--var",
      `TREASURY_WALLET:${meta.treasuryWallet}`,
      "--var",
      "PUBLIC_ORIGIN:http://localhost:5173",
      "--var",
      "BETTER_AUTH_URL:http://localhost:5173",
      "--var",
      "PASSKEY_RP_ID:localhost",
      "--var",
      "PASSKEY_ORIGIN:http://localhost:5173",
      "--var",
      "TRUSTED_ORIGINS:http://localhost:5173",
      "--var",
      "DEV_EMAIL_LOG:1",
    ],
    "wrangler",
    localEnv,
  );
  await waitFor("http://127.0.0.1:8787/api/health", "Worker");

  console.log("→ starting Vite on :5173");
  start(["vite", "apps/web", "--port", "5173"], "vite", { ...process.env });

  console.log("\n  WikiGems local stack is live at http://localhost:5173");
  console.log("  Use localhost (not 127.0.0.1) so WebAuthn passkeys bind.");
  console.log(`  Solana LiteSVM RPC: ${chain.server.url.href}`);
  console.log(`  Program ID:         ${meta.programId}`);
  console.log(`  Local USDC mint:    ${meta.usdcMint}`);
  console.log(
    "  Fund test USDC:     bun run dev:faucet <wallet-address> [dollars]",
  );
  console.log(
    "  Email verification: 6-digit OTP codes print directly in this terminal.\n",
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  shutdown(1);
}
