// A query word that is also an Object.prototype member must not turn every score into NaN.
import { describe, it, expect } from "vitest";
import { buildIndex, searchBrain } from "../scripts/brain-search.mjs";

describe("brain search: the word 'constructor'", () => {
  it("keeps real, ranked scores", () => {
    buildIndex();
    const hits = searchBrain("polish plural constructor", 5) as { score: number }[];
    expect(hits.length).toBeGreaterThan(0);
    const scores = hits.map((h) => h.score);
    expect(scores.every((s) => Number.isFinite(s))).toBe(true);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });
});
