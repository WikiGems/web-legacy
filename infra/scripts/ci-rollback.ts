import { captureCommand, runCommand, setGithubOutput } from "./ci-helpers";

/**
 * Emergency production rollback orchestrator invoked by `.github/workflows/rollback.yml`.
 */
const mode = process.env.ROLLBACK_MODE || "instant";
const targetTag = process.env.TARGET_TAG?.trim() || "";
const targetVersionId = process.env.TARGET_VERSION_ID?.trim() || "";
const reason =
  process.env.ROLLBACK_REASON?.trim() || "Manual emergency rollback";
const stage = "prod";

if (mode === "instant") {
  const args = ["bun", "infra/scripts/rollback-worker.ts", `--stage=${stage}`];
  if (targetVersionId) args.push(`--version-id=${targetVersionId}`);
  if (targetTag) args.push(`--tag=${targetTag}`);
  runCommand(args, { env: { ROLLBACK_REASON: reason } });
} else if (mode === "redeploy-tag") {
  if (!targetTag) {
    throw new Error("TARGET_TAG is required when mode is redeploy-tag.");
  }
  runCommand(["bun", "run", "build"]);
  runCommand(
    [
      "bun",
      "run",
      "--cwd",
      "infra",
      "alchemy",
      "deploy",
      "--stage",
      stage,
      "--yes",
      "--no-input",
    ],
    {
      env: {
        TURSO_GROUP: process.env.TURSO_GROUP || "default",
        SOLANA_RPC_URL:
          process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
        SOLANA_CLUSTER: process.env.SOLANA_CLUSTER || "devnet",
        WIKIGEMS_PROGRAM_ID:
          process.env.WIKIGEMS_PROGRAM_ID ||
          "3KBQ1Y9YZbKmYKhnXM1u8fcEBHEtizgW3hcBZSYnuUjL",
        USDC_MINT:
          process.env.USDC_MINT ||
          "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
        WIKIGEMS_RELEASE_TAG: targetTag,
        WIKIGEMS_RELEASE_MESSAGE: `Rollback to ${targetTag}: ${reason}`,
      },
    },
  );
} else {
  throw new Error(`Unsupported rollback mode: ${mode}`);
}

const resolved = captureCommand([
  "bun",
  "infra/scripts/worker-url.ts",
  `--stage=${stage}`,
]);
if (!resolved.ok || !resolved.stdout) {
  throw new Error(`Failed to resolve production URL: ${resolved.stderr}`);
}
setGithubOutput("url", resolved.stdout);
runCommand(["bun", "run", "smoke", resolved.stdout]);
