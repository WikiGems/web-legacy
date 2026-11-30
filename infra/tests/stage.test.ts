import { describe, expect, it } from "vitest";
import { resolveStageConfig, sanitizeStageName } from "../src/stage";

describe("infra stage naming", () => {
  it("normalizes arbitrary stage strings into valid cloud identifiers", () => {
    expect(sanitizeStageName("PR_42/Feature!")).toBe("pr-42-feature");
    expect(sanitizeStageName("  ---prod---  ")).toBe("prod");
    expect(sanitizeStageName("___")).toBe("dev");
  });

  it("bounds physical names to 63 characters without trailing dashes", () => {
    const config = resolveStageConfig(
      `pr-${"a".repeat(45)}---${"b".repeat(40)}`,
    );
    expect(config.workerName.length).toBeLessThanOrEqual(63);
    expect(config.avatarsBucketName.length).toBeLessThanOrEqual(63);
    expect(config.databaseName.length).toBeLessThanOrEqual(63);
    expect(config.avatarsBucketName.endsWith("-")).toBe(false);
  });
});
