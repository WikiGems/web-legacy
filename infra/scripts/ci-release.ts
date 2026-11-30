import {
  captureCommand,
  getRepoSlug,
  githubApi,
  runCommand,
  setGithubOutput,
} from "./ci-helpers";

/**
 * Production release orchestrator invoked by `.github/workflows/release.yml`.
 *
 * Verifies the release tag sits on `origin/main`, runs full checks & build,
 * plans and deploys via Alchemy, applies forward-only migrations, runs a live
 * smoke test (auto-rolling back on failure), and publishes the GitHub Release.
 */
const tag = process.env.RELEASE_TAG?.trim();
if (!tag) {
  throw new Error("RELEASE_TAG environment variable is required.");
}
const dryRun = process.env.DRY_RUN === "true";
const publishRelease = process.env.PUBLISH_RELEASE === "true";
const stage = "prod";

runCommand(["git", "fetch", "origin", "main", "--quiet"]);
const onMain = captureCommand([
  "git",
  "merge-base",
  "--is-ancestor",
  "HEAD",
  "origin/main",
]);
if (!onMain.ok) {
  const shortSha = captureCommand([
    "git",
    "rev-parse",
    "--short",
    "HEAD",
  ]).stdout;
  throw new Error(
    `Release ref ${tag} (${shortSha}) is not an ancestor of origin/main.`,
  );
}

runCommand(["bun", "run", "check"]);
runCommand(["bun", "run", "check:architecture"]);
runCommand(["bun", "run", "db:check"]);
runCommand(["bun", "run", "build"]);

const deployEnv = {
  TURSO_GROUP: process.env.TURSO_GROUP || "default",
  SOLANA_RPC_URL: process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com",
  SOLANA_CLUSTER: process.env.SOLANA_CLUSTER || "devnet",
  WIKIGEMS_PROGRAM_ID:
    process.env.WIKIGEMS_PROGRAM_ID ||
    "3KBQ1Y9YZbKmYKhnXM1u8fcEBHEtizgW3hcBZSYnuUjL",
  USDC_MINT:
    process.env.USDC_MINT || "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
  WIKIGEMS_RELEASE_TAG: tag,
  WIKIGEMS_RELEASE_MESSAGE: `Release ${tag}`,
};

runCommand(
  [
    "bun",
    "run",
    "--cwd",
    "infra",
    "alchemy",
    "plan",
    "--stage",
    stage,
    "--no-input",
    "--detailed",
  ],
  { env: deployEnv },
);

if (dryRun) {
  console.log(`Dry run complete for ${tag}; skipping deploy.`);
  process.exit(0);
}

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
  { env: deployEnv },
);

runCommand(["bun", "run", "db:migrate:stage", "--", `--stage=${stage}`]);

const resolved = captureCommand([
  "bun",
  "infra/scripts/worker-url.ts",
  `--stage=${stage}`,
]);
if (!resolved.ok || !resolved.stdout) {
  throw new Error(`Failed to resolve production URL: ${resolved.stderr}`);
}
const url = resolved.stdout;
setGithubOutput("url", url);

try {
  runCommand(["bun", "run", "smoke", url]);
} catch (error) {
  console.error(
    `Production smoke check failed on ${tag} — triggering automatic rollback.`,
  );
  runCommand([
    "bun",
    "infra/scripts/rollback-worker.ts",
    `--stage=${stage}`,
    `--reason=Auto-rollback after failed smoke check on ${tag}`,
  ]);
  throw error;
}

if (publishRelease) {
  const { owner, repo } = getRepoSlug();
  const existing = await githubApi(
    `/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`,
  );
  if (existing.status === 404) {
    const created = await githubApi(`/repos/${owner}/${repo}/releases`, {
      method: "POST",
      body: {
        tag_name: tag,
        name: tag,
        generate_release_notes: true,
        body: `Deployed to production: ${url}`,
      },
    });
    if (created.status >= 400) {
      throw new Error(`Failed to create GitHub Release (${created.status})`);
    }
  }
}
