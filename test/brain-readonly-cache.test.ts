import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
let root = "";

afterEach(() => {
  if (!root) return;
  chmodSync(join(root, "brain"), 0o755);
  rmSync(root, { recursive: true, force: true });
});

describe("brain search: read-only install", () => {
  // root ignores folder permissions, so the state cannot be set up as root.
  it.skipIf(process.getuid?.() === 0)("still answers a search, and --reindex still reports the failed write", () => {
    root = mkdtempSync(join(tmpdir(), "parrot-readonly-"));
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "brain"));
    cpSync(join(REPO, "scripts", "brain-search.mjs"), join(root, "scripts", "brain-search.mjs"));
    writeFileSync(join(root, "brain", "NOTES.md"), "# P1 Zebra\n\nzebra crossing\n");
    chmodSync(join(root, "brain"), 0o555);
    const run = (...args: string[]) =>
      spawnSync("node", [join(root, "scripts", "brain-search.mjs"), ...args], { encoding: "utf8" });

    const search = run("zebra");
    expect(search.status).toBe(0);
    expect(search.stdout).toContain("NOTES.md P1");

    expect(run("--reindex").status).not.toBe(0);
  });
});
