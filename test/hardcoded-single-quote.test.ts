// JSX attributes may use single quotes. The copy inside them bypasses the catalog all the same.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findHardcodedStrings } from "../src/lib/hardcoded-heuristic.js";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", ".claude", "hooks", "i18n-string-gate.js");

/** The exit code of the string gate hook for a Write of this content (2 = blocked). */
function hookStatus(content: string): number | null {
  const input = JSON.stringify({ tool_name: "Write", tool_input: { file_path: "/x/Search.tsx", content } });
  return spawnSync(process.execPath, [HOOK], { input, encoding: "utf8" }).status;
}

describe("hardcoded strings in single-quoted attributes", () => {
  it("flags a single-quoted placeholder", () => {
    const found = findHardcodedStrings("x.tsx", "<input placeholder='Search products' />");
    expect(found.map((f) => [f.kind, f.text])).toEqual([["jsx-attribute:placeholder", "Search products"]]);
  });

  it("keeps an apostrophe inside double quotes, and skips technical attributes", () => {
    expect(findHardcodedStrings("x.tsx", '<img alt="Don\'t panic now" />')[0]?.text).toBe("Don't panic now");
    expect(findHardcodedStrings("x.tsx", "<div className='flex items-center' />").length).toBe(0);
  });

  it("still sees an attribute inside a single-quoted string of markup", () => {
    const line = "const html = '<input placeholder=\"Search products\" />';";
    expect(findHardcodedStrings("x.tsx", line).map((f) => f.text)).toEqual(["Search products"]);
    expect(hookStatus(line)).toBe(2);
  });

  it("the string gate hook blocks a single-quoted placeholder and allows a technical attribute", () => {
    expect(hookStatus("<input placeholder='Search products' />")).toBe(2);
    expect(hookStatus("<div className='flex items-center' />")).toBe(0);
  });
});
