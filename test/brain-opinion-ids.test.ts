import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
let root = "";

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("brain search: opinion IDs", () => {
  it("cites every opinion O1 to O25 by its own ID", () => {
    // A copy, so the test never writes the index of the real brain.
    root = mkdtempSync(join(tmpdir(), "parrot-opinions-"));
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "brain"));
    cpSync(join(REPO, "scripts", "brain-search.mjs"), join(root, "scripts", "brain-search.mjs"));
    cpSync(join(REPO, "brain", "OPINIONS.md"), join(root, "brain", "OPINIONS.md"));

    // Every opinion gives its reason with the word "Because".
    const out = execFileSync(
      "node",
      [join(root, "scripts", "brain-search.mjs"), "because", "--limit", "100", "--json"],
      { encoding: "utf8" },
    );
    const ids = (JSON.parse(out) as { hits: { entryId: string | null }[] }).hits.map((h) => h.entryId);
    for (let n = 1; n <= 25; n++) expect(ids).toContain(`O${n}`);
  });
});
