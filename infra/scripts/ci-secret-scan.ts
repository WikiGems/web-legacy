import { readFileSync } from "node:fs";
import { captureCommand, runCommand } from "./ci-helpers";

/**
 * Secret scan runner invoked inside the Flox/Nix environment in `.github/workflows/ci.yml`.
 *
 * Uses `gitleaks` from PATH if locked in `.flox/env/manifest.lock`; otherwise runs
 * `gitleaks` from the exact same pinned Nixpkgs revision recorded in `manifest.lock`.
 */
const resolveGitleaksCommand = (): readonly string[] => {
  if (captureCommand(["which", "gitleaks"]).ok) {
    return ["gitleaks"];
  }
  const lock = JSON.parse(readFileSync(".flox/env/manifest.lock", "utf8")) as {
    readonly packages?: ReadonlyArray<{ readonly rev?: string }>;
  };
  const rev = lock.packages?.find((pkg) => typeof pkg.rev === "string")?.rev;
  if (!rev) {
    throw new Error(
      "Could not resolve pinned nixpkgs rev from .flox/env/manifest.lock.",
    );
  }
  return [
    "nix",
    "--extra-experimental-features",
    "nix-command flakes",
    "run",
    `github:NixOS/nixpkgs/${rev}#gitleaks`,
    "--",
  ];
};

const gitleaks = resolveGitleaksCommand();

runCommand([
  ...gitleaks,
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
    ...gitleaks,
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
