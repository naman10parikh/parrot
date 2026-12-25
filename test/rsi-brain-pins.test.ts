// The RSI loop must notice when the brain no longer claims a tracked major version.
// Runs a copy of the engine in a temporary repository, with no npm on PATH, so there is no network call.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MATRIX = readFileSync(join(REPO_ROOT, "brain", "TOOL-MATRIX.md"), "utf8");

describe("RSI brain pin check", () => {
  let root: string;
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "parrot-rsi-")));
    mkdirSync(join(root, "workflows"));
    mkdirSync(join(root, "brain"));
    writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
    copyFileSync(join(REPO_ROOT, "workflows", "rsi.workflow.js"), join(root, "workflows", "rsi.workflow.js"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function gaps(matrix: string): string[] {
    writeFileSync(join(root, "brain", "TOOL-MATRIX.md"), matrix);
    execFileSync(process.execPath, [join(root, "workflows", "rsi.workflow.js"), "--deterministic"], {
      env: { PATH: root },
      stdio: "ignore",
    });
    const proposal = JSON.parse(readFileSync(join(root, ".rsi", "proposal.json"), "utf8")) as { brainPinGaps: { pkg: string }[] };
    return proposal.brainPinGaps.map((g) => g.pkg);
  }

  it("finds every tracked pin in the brain as it stands", () => {
    expect(gaps(MATRIX)).toEqual([]);
  });

  it("reports a gap for each major pin when the brain claims another major", () => {
    const moved = MATRIX.replace(/\^\d+/g, "^0");
    expect(gaps(moved)).toEqual(expect.arrayContaining(["i18next", "react-intl", "@lingui/core"]));
  });
});
