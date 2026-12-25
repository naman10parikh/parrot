// Arrows, comparisons and generics use `<` and `>` too. They are code, not copy.
import { describe, expect, it } from "vitest";
import { findHardcodedStrings } from "../src/lib/hardcoded-heuristic.js";

describe("code that looks like JSX text", () => {
  it.each([
    "const shown = items.filter((i) => i.count < max);",
    "if (rows.length > min && rows.length < max) return null;",
    "const seen = useRef<Map<string, number>>(new Map<string, number>());",
  ])("does not flag %s", (line) => {
    expect(findHardcodedStrings("x.tsx", line)).toEqual([]);
  });

  it("still flags text between tags, fragments and components", () => {
    const src = "<p>Add to cart<br/>or save it<Icon /></p>\n<>Welcome back friend</>";
    expect(findHardcodedStrings("x.tsx", src).map((f) => f.text)).toEqual([
      "Add to cart",
      "or save it",
      "Welcome back friend",
    ]);
  });
});
