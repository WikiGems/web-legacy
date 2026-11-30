import { appendFileSync } from "node:fs";

export const runCommand = (
  cmd: readonly string[],
  options: {
    readonly cwd?: string;
    readonly env?: Record<string, string | undefined>;
  } = {},
): void => {
  console.log(`$ ${cmd.join(" ")}`);
  const res = Bun.spawnSync([...cmd], {
    cwd: options.cwd,
    env: options.env ? { ...process.env, ...options.env } : process.env,
    stdout: "inherit",
    stderr: "inherit",
  });
  if (res.exitCode !== 0) {
    throw new Error(`Command failed (${res.exitCode}): ${cmd.join(" ")}`);
  }
};

export const captureCommand = (
  cmd: readonly string[],
  cwd?: string,
): {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
} => {
  const res = Bun.spawnSync([...cmd], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    ok: res.exitCode === 0,
    stdout: res.stdout.toString("utf8").trim(),
    stderr: res.stderr.toString("utf8").trim(),
  };
};

export const setGithubOutput = (name: string, value: string): void => {
  const file = process.env.GITHUB_OUTPUT;
  if (file) {
    appendFileSync(file, `${name}=${value}\n`, "utf8");
  }
};

export const appendStepSummary = (markdown: string): void => {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) {
    appendFileSync(file, `${markdown}\n`, "utf8");
  } else {
    console.log(markdown);
  }
};

export const missingEnvVars = (names: readonly string[]): string[] =>
  names.filter((name) => !process.env[name]?.trim().length);

export const githubApi = async <T>(
  path: string,
  init: { readonly method?: string; readonly body?: unknown } = {},
): Promise<{ readonly status: number; readonly data: T }> => {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    throw new Error("GITHUB_TOKEN is required for GitHub API calls.");
  }
  const res = await fetch(`https://api.github.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await res.text();
  const data = (text ? JSON.parse(text) : undefined) as T;
  return { status: res.status, data };
};

export const getRepoSlug = (): {
  readonly owner: string;
  readonly repo: string;
} => {
  const slug = process.env.GITHUB_REPOSITORY ?? "WikiGems/web-legacy";
  const [owner, repo] = slug.split("/");
  if (!owner || !repo) {
    throw new Error(`Invalid GITHUB_REPOSITORY: ${slug}`);
  }
  return { owner, repo };
};

export const upsertStickyPrComment = async (
  prNumber: number,
  marker: string,
  body: string,
): Promise<void> => {
  const { owner, repo } = getRepoSlug();
  const list = await githubApi<
    Array<{ readonly id: number; readonly body?: string }>
  >(`/repos/${owner}/${repo}/issues/${prNumber}/comments?per_page=100`);
  if (list.status >= 400) {
    throw new Error(`Failed to list PR #${prNumber} comments (${list.status})`);
  }
  const existing = list.data.find((c) => c.body?.includes(marker));
  if (existing) {
    const update = await githubApi(
      `/repos/${owner}/${repo}/issues/comments/${existing.id}`,
      { method: "PATCH", body: { body } },
    );
    if (update.status >= 400) {
      throw new Error(`Failed to update PR comment (${update.status})`);
    }
  } else {
    const create = await githubApi(
      `/repos/${owner}/${repo}/issues/${prNumber}/comments`,
      { method: "POST", body: { body } },
    );
    if (create.status >= 400) {
      throw new Error(`Failed to create PR comment (${create.status})`);
    }
  }
};
