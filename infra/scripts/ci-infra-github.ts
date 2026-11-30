import { appendStepSummary, missingEnvVars, runCommand } from "./ci-helpers";

/**
 * GitHub repository governance reconciler invoked by `.github/workflows/infra-github.yml`.
 */
const missing = missingEnvVars([
  "GITHUB_TOKEN",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_ACCOUNT_ID",
]);
if (missing.length > 0) {
  appendStepSummary(
    `Skipping GitHub IaC reconciliation (configure \`GH_GOVERNANCE_TOKEN\`, \`CLOUDFLARE_API_TOKEN\`, and \`CLOUDFLARE_ACCOUNT_ID\` in the \`production\` environment).`,
  );
  process.exit(0);
}

runCommand([
  "bun",
  "run",
  "--cwd",
  "infra",
  "alchemy",
  "plan",
  "github.run.ts",
  "--stage",
  "main",
  "--no-input",
  "--detailed",
]);

if (process.env.APPLY === "true") {
  const args = [
    "bun",
    "run",
    "--cwd",
    "infra",
    "alchemy",
    "deploy",
    "github.run.ts",
    "--stage",
    "main",
    "--yes",
    "--no-input",
  ];
  if (process.env.ADOPT === "true") {
    args.push("--adopt");
  }
  runCommand(args);
}
