import {
  appendStepSummary,
  captureCommand,
  missingEnvVars,
  runCommand,
  setGithubOutput,
  upsertStickyPrComment,
} from "./ci-helpers";

/**
 * PR preview deploy / teardown orchestrator invoked by `.github/workflows/preview.yml`.
 */
const mode = process.argv.includes("--destroy") ? "destroy" : "deploy";
const prNumber = Number(process.env.PR_NUMBER);
if (!Number.isInteger(prNumber) || prNumber <= 0) {
  throw new Error("PR_NUMBER environment variable must be a positive integer.");
}

const stage = `pr-${prNumber}`;
const marker = "<!-- wikigems-preview -->";

const requiredCreds =
  mode === "deploy"
    ? [
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
        "TURSO_API_TOKEN",
        "TURSO_ORG",
        "BETTER_AUTH_SECRET",
      ]
    : [
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
        "TURSO_API_TOKEN",
        "TURSO_ORG",
      ];

const missing = missingEnvVars(requiredCreds);
if (missing.length > 0) {
  appendStepSummary(
    [
      `### Preview ${mode} skipped`,
      "Configure the following in the GitHub `preview` environment to enable automatic PR previews:",
      `\`${missing.join(" ")}\``,
    ].join("\n"),
  );
  process.exit(0);
}

if (mode === "deploy") {
  const headSha = (process.env.HEAD_SHA ?? "unknown").slice(0, 7);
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
        WIKIGEMS_RELEASE_TAG: stage,
        WIKIGEMS_RELEASE_MESSAGE: `PR #${prNumber} (${headSha})`,
      },
    },
  );
  runCommand(["bun", "run", "db:migrate:stage", "--", `--stage=${stage}`]);

  const resolved = captureCommand([
    "bun",
    "infra/scripts/worker-url.ts",
    `--stage=${stage}`,
  ]);
  if (!resolved.ok || !resolved.stdout) {
    throw new Error(`Failed to resolve preview URL: ${resolved.stderr}`);
  }
  const url = resolved.stdout;
  setGithubOutput("url", url);

  runCommand(["bun", "run", "smoke", url]);

  await upsertStickyPrComment(
    prNumber,
    marker,
    [
      marker,
      `### Preview environment ready (\`${stage}\`)`,
      "",
      `- **URL:** ${url}`,
      `- **Turso DB:** \`wikigems-${stage}\` (ephemeral, destroyed on PR close)`,
      `- **R2 Bucket:** \`wikigems-avatars-${stage}\``,
      `- **Commit:** \`${headSha}\``,
    ].join("\n"),
  );
} else {
  runCommand(
    [
      "bun",
      "run",
      "--cwd",
      "infra",
      "alchemy",
      "destroy",
      "--stage",
      stage,
      "--yes",
      "--no-input",
    ],
    {
      env: {
        TURSO_GROUP: process.env.TURSO_GROUP || "default",
        BETTER_AUTH_SECRET:
          process.env.BETTER_AUTH_SECRET || "teardown-placeholder-secret",
      },
    },
  );

  await upsertStickyPrComment(
    prNumber,
    marker,
    `${marker}\n### Preview environment torn down (\`${stage}\`)\n\nWorker, R2 bucket, and ephemeral Turso database have been destroyed.`,
  );
}
