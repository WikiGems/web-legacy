/**
 * Launch the deterministic WikiGems 3D Demo:
 *   1. Ensures wikigems_program.so and mpl_core.so exist
 *   2. Starts the Rust LiteSVM + Axum demo server on :4000
 *   3. Starts the Three.js Vite dev server on :5174 (or serves built static bundle on :4000 with `--prod`)
 *
 * Usage:
 *   bun run demo                 # dev mode (Rust :4000 + Vite :5174 with HMR)
 *   bun run demo -- --prod       # production-style single Rust server serving static Three.js bundle on :4000
 *   bun run demo -- --seed 1337  # custom deterministic seed
 */
import { existsSync } from "node:fs";

const args = process.argv.slice(2);
const prodMode = args.includes("--prod");
const seedIndex = args.indexOf("--seed");
const seed =
  seedIndex >= 0 && args[seedIndex + 1]
    ? args[seedIndex + 1]
    : (process.env.DEMO_SEED ?? "42");
const port = process.env.DEMO_PORT ?? "4000";

const children: Bun.Subprocess[] = [];
let shuttingDown = false;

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

async function runStep(command: string[], label: string) {
  const proc = Bun.spawn(command, {
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env },
  });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${label} failed (exit ${code}).`);
}

async function waitFor(url: string, label: string, attempts = 240) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.ok) return;
    } catch {
      // retry
    }
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`);
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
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
  if (!existsSync("programs/wikigems/tests/fixtures/mpl_core.so")) {
    console.log("→ fetching pinned Metaplex Core fixture");
    await runStep(
      ["bun", "--no-env-file", "scripts/fetch-test-programs.ts"],
      "Metaplex Core fixture fetch",
    );
  }

  if (!existsSync("target/deploy/wikigems_program.so")) {
    console.log("→ building wikigems Solana program");
    await runStep(["bun", "run", "build:program"], "Solana program build");
  }

  if (prodMode) {
    console.log("→ building Three.js static web bundle");
    await runStep(["bun", "run", "demo:build:web"], "Three.js web build");
  }

  const serverEnv = {
    ...process.env,
    ...(prodMode ? { DEMO_STATIC_DIR: "apps/demo-web/dist" } : {}),
    DEMO_SEED: seed,
    DEMO_PORT: port,
  };

  console.log(
    `→ starting Rust deterministic LiteSVM demo server on :${port} (seed=${seed})`,
  );
  start(
    ["cargo", "run", "--locked", "-p", "wikigems-demo-server"],
    "demo-server",
    serverEnv,
  );
  await waitFor(`http://127.0.0.1:${port}/health`, "Rust demo server");

  if (!prodMode) {
    console.log("→ starting Three.js Vite dev server on :5174");
    start(["bun", "run", "--cwd", "apps/demo-web", "dev"], "demo-web", {
      ...process.env,
      DEMO_PORT: port,
    });
    console.log("\n  WikiGems 3D Demo is live at http://localhost:5174");
    console.log(`  Rust LiteSVM backend:       http://127.0.0.1:${port}`);
    console.log(`  Deterministic seed:         #${seed}\n`);
  } else {
    console.log(
      `\n  WikiGems 3D Demo (single-server web bundle) is live at http://127.0.0.1:${port}`,
    );
    console.log(`  Deterministic seed: #${seed}\n`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  shutdown(1);
}
