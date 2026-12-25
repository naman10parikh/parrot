// `parrot extract` must not report a clean scan of a folder that does not exist.
import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runExtract } from "../src/cli/commands/extract.js";

describe("extract on a missing app directory", () => {
  it("throws, and still accepts a real empty directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "parrot-extract-"));
    try {
      expect(() => runExtract(join(dir, "nope"))).toThrow(/does not exist/);
      expect(runExtract(dir).hardcoded).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
