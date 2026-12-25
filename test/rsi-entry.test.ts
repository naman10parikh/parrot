// The RSI loop must run from any folder, including one with a space in its name.
// Runs a copy of the engine in a temporary repository, with no npm on PATH, so there is no network call.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..", "workflows", "rsi.workflow.js");

describe("RSI entry point", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "parrot rsi "));
    mkdirSync(join(root, "workflows"));
    writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
    copyFileSync(ENGINE, join(root, "workflows", "rsi.workflow.js"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("runs from a folder with a space in its name", () => {
    const out = execFileSync(process.execPath, [join(root, "workflows", "rsi.workflow.js"), "--deterministic"], {
      env: { PATH: root },
      encoding: "utf8",
    });
    expect(out).toContain("RSI deterministic pass complete");
    expect(existsSync(join(root, ".rsi", "proposal.json"))).toBe(true);
  });
});
