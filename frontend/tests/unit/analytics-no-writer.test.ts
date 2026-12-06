import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN = /\b(applyVoiceIntent|setParams|setSearchParams|useSearchParams)\b/;

describe("analytics surface never writes dashboard state", () => {
  it("does not import or call a report-state writer", () => {
    const files = [
      ...readdirSync("src/analytics").map((name) => join("src/analytics", name)),
      ...readdirSync("src/components/analytics").map((name) =>
        join("src/components/analytics", name)),
    ].filter((path) => /\.(ts|tsx)$/.test(path));
    expect(files.length).toBeGreaterThan(0);
    for (const path of files) {
      expect(FORBIDDEN.test(readFileSync(path, "utf8")), path).toBe(false);
    }
  });
});
