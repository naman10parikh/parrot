import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "parrot-check-empty-"));
  mkdirSync(join(dir, "messages"));
  writeFileSync(join(dir, "messages", "pl.json"), JSON.stringify({ title: "x" }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runCheck with an emptied baseline catalog", () => {
  it.each(["{}", "[]"])("fails when en.json is %s and pl.json has messages", (en) => {
    writeFileSync(join(dir, "messages", "en.json"), en);
    const result = runCheck(dir, []);
    expect(result.pass).toBe(false);
    expect(result.failures).toContainEqual(expect.objectContaining({ check: "key-completeness", locale: "en" }));
  });
});
