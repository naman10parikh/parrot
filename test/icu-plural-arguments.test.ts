// Each plural argument is judged on its own branches, by its own (cardinal or ordinal) rules (S3/P6).
import { describe, it, expect } from "vitest";
import { inspectIcu } from "../src/lib/icu-parse.js";

const p6 = (message: string, locale: string) => inspectIcu(message, locale).warnings.filter((w) => w.pitfall === "P6");

describe("icu inspector: one plural argument at a time", () => {
  it("a complete plural does not mask an incomplete one in the same message (pl)", () => {
    const found = p6(
      "{files, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}} w " +
        "{folders, plural, one {# folderze} other {# folderach}}",
      "pl",
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toMatch(/few, many/);
  });

  it("selectordinal uses the ordinal categories of the locale", () => {
    expect(p6("{n, selectordinal, other {#.}}", "pl")).toHaveLength(0);
    expect(p6("{n, selectordinal, one {#st} other {#th}}", "en")[0]?.message).toMatch(/two, few/);
  });

  it("nested, offset and quoted-brace messages that are complete stay clean", () => {
    expect(p6("{g, select, male {{n, plural, offset:1 =0 {none} one {'{'#} other {#}}} other {x}}", "en")).toHaveLength(0);
  });
});
