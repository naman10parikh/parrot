// The eval gate must run from any clone path. A space in the path once made it exit 0 with no output.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("eval/eval.mjs entry point", () => {
  let base: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "parrot-eval-"));
  });
  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  it("runs, and reports red, from a folder with a space in its name", () => {
    // An empty repository: every structural check that needs a file must fail.
    const evalDir = join(base, "my projects", "eval");
    mkdirSync(join(evalDir, "golden"), { recursive: true });
    const runner = join(evalDir, "eval.mjs");
    copyFileSync(join(REPO_ROOT, "eval", "eval.mjs"), runner);

    const run = spawnSync(process.execPath, [runner, "--level", "1"], { encoding: "utf8" });

    expect(run.stdout).toContain("L1 (structural)");
    expect(run.status).toBe(1);
  });
});
