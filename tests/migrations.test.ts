import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runMigrations } from "../scripts/migrate";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("migrations ledger", () => {
  it("applies every SQL migration once and is idempotent on re-run", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wikigems-migrations-"));
    tempDirs.push(dir);
    const url = `file:${join(dir, "test.db")}`;

    const first = await runMigrations({ url, quiet: true });
    expect(first.applied.length).toBeGreaterThan(0);

    const second = await runMigrations({ url, quiet: true });
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual(first.applied);
  });
});
