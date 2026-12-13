import { runCommand } from "./ci-helpers";

runCommand([
  "gitleaks",
  "detect",
  "--source",
  ".",
  "--no-git",
  "--config",
  ".gitleaks.toml",
  "--redact",
  "--verbose",
]);

const eventName = process.env.EVENT_NAME;
const prBase = process.env.PR_BASE?.trim();
const prHead = process.env.PR_HEAD?.trim();
if (eventName === "pull_request" && prBase && prHead) {
  runCommand([
    "gitleaks",
    "detect",
    "--source",
    ".",
    `--log-opts=${prBase}..${prHead}`,
    "--config",
    ".gitleaks.toml",
    "--redact",
    "--verbose",
  ]);
}
