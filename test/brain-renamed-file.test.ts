import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
let root = "";

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("brain search: renamed and deleted files", () => {
  it("stops citing a file that is no longer there", () => {
    root = mkdtempSync(join(tmpdir(), "parrot-renamed-"));
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "brain"));
    cpSync(join(REPO, "scripts", "brain-search.mjs"), join(root, "scripts", "brain-search.mjs"));
    writeFileSync(join(root, "brain", "KEEP.md"), "# Keep\n\nother words\n");
    writeFileSync(join(root, "brain", "OLD.md"), "# Animal\n\nzebra crossing\n");
    const files = () => {
      const out = execFileSync("node", [join(root, "scripts", "brain-search.mjs"), "zebra", "--json"], {
        encoding: "utf8",
      });
      return (JSON.parse(out) as { hits: { file: string }[] }).hits.map((h) => h.file);
    };

    expect(files()).toEqual([join("brain", "OLD.md")]);
    renameSync(join(root, "brain", "OLD.md"), join(root, "brain", "NEW.md"));
    expect(files()).toEqual([join("brain", "NEW.md")]);
    rmSync(join(root, "brain", "NEW.md"));
    expect(files()).toEqual([]);
  });
});
