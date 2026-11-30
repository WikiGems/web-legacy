import { isSquashMerged } from "../../scripts/git-prune";
import {
  appendStepSummary,
  captureCommand,
  getRepoSlug,
  githubApi,
} from "./ci-helpers";

/**
 * Remote branch garbage collection for GitHub Actions (`branch-gc.yml`).
 *
 * Prunes merged and squash-merged remote branches that are not protected,
 * not `main`/`master`/`release/*`, and have no open pull request.
 */
const dryRun =
  process.argv.includes("--dry-run") || process.env.DRY_RUN === "true";
const { owner, repo } = getRepoSlug();
const cwd = process.cwd();

const listAll = async <T>(basePath: string): Promise<T[]> => {
  const items: T[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const sep = basePath.includes("?") ? "&" : "?";
    const res = await githubApi<T[]>(
      `${basePath}${sep}per_page=100&page=${page}`,
    );
    if (res.status >= 400) {
      throw new Error(`GitHub API ${basePath} failed (${res.status})`);
    }
    items.push(...res.data);
    if (res.data.length < 100) break;
  }
  return items;
};

const [openPrs, branches] = await Promise.all([
  listAll<{ readonly head: { readonly ref: string } }>(
    `/repos/${owner}/${repo}/pulls?state=open`,
  ),
  listAll<{ readonly name: string; readonly protected: boolean }>(
    `/repos/${owner}/${repo}/branches`,
  ),
]);

const openBranches = new Set(openPrs.map((pr) => pr.head.ref));
const baseRef = "origin/main";
const pruned: string[] = [];
const kept: string[] = [];

for (const branch of branches) {
  const { name } = branch;
  if (
    name === "main" ||
    name === "master" ||
    name.startsWith("release/") ||
    branch.protected ||
    openBranches.has(name)
  ) {
    continue;
  }

  const ref = `origin/${name}`;
  const isAncestor = captureCommand(
    ["git", "merge-base", "--is-ancestor", ref, baseRef],
    cwd,
  ).ok;
  const reason = isAncestor
    ? "merged"
    : isSquashMerged(ref, baseRef, cwd)
      ? "squash-merged"
      : undefined;

  if (!reason) {
    kept.push(name);
    continue;
  }

  if (!dryRun) {
    const del = await githubApi(
      `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(name)}`,
      { method: "DELETE" },
    );
    if (del.status >= 400 && del.status !== 404) {
      throw new Error(`Failed to delete branch ${name} (${del.status})`);
    }
  }
  pruned.push(`${name} (${reason})`);
}

const lines = [
  `### Remote Branch Garbage Collection (${dryRun ? "dry-run" : "live"})`,
  "",
  pruned.length === 0
    ? "No merged remote branches to prune."
    : `${dryRun ? "Would prune" : "Pruned"}:\n${pruned.map((b) => `- \`${b}\``).join("\n")}`,
];
if (kept.length > 0) {
  lines.push("", `Kept unmerged: ${kept.map((b) => `\`${b}\``).join(", ")}`);
}

appendStepSummary(lines.join("\n"));
