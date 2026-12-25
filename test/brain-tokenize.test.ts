import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without types
import { searchBrain } from "../scripts/brain-search.mjs";

interface Hit {
  file: string;
  entryId: string | null;
  score: number;
}
const search = searchBrain as (query: string, limit?: number) => Hit[];
const inMap = (hits: Hit[], id: string) => hits.find((h) => h.file.endsWith("EXPERTISE-MAP.md") && h.entryId === id);

describe("brain search tokens", () => {
  it("keeps the number of an entry ID, so JTBD-4 fits its own section better than JTBD-9 does", () => {
    const own = inMap(search("JTBD-4", 5000), "JTBD-4");
    const other = inMap(search("JTBD-9", 5000), "JTBD-4");
    expect(own?.score).toBeGreaterThan(other?.score ?? 0);
  });

  it("finds Arabic-script text that is in the brain", () => {
    expect(inMap(search("٠١٢", 5000), "JTBD-3")).toBeDefined();
  });
});
