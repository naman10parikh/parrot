import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without types
import { searchBrain } from "../scripts/brain-search.mjs";

interface Hit {
  file: string;
  entryId: string | null;
  snippet: string;
}
const search = searchBrain as (query: string, limit?: number) => Hit[];

describe("brain search snippet", () => {
  it("shows a line that holds the term as a whole word", () => {
    const hit = search("ar", 5000).find((h) => h.file.endsWith("EXPERTISE-MAP.md") && h.entryId === "JTBD-9");
    expect(hit?.snippet).toMatch(/\bar\b/i);
  });
});
