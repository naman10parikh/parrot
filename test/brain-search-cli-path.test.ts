// The brain-search CLI must run from a repo path that has a space in it, not exit 0 with no output.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "brain-search.mjs");

describe("brain-search CLI entry", () => {
  let repo: string;
  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), "parrot brain "));
    mkdirSync(join(repo, "scripts"));
    mkdirSync(join(repo, "brain"));
    copyFileSync(SCRIPT, join(repo, "scripts", "brain-search.mjs"));
    writeFileSync(join(repo, "brain", "KNOWN-PITFALLS.md"), "# P6 Polish plural\n\nPolish needs few and many.\n");
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it("prints hits when the repo path contains a space", () => {
    const out = execFileSync(process.execPath, [join(repo, "scripts", "brain-search.mjs"), "polish plural", "--json"], {
      encoding: "utf8",
    });
    expect(out).toContain('"entryId": "P6"');
  });
});
