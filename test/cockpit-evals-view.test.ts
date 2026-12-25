/** The cockpit eval view: blockingFail is an ARRAY of ids, so [] must read as green and "none". */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "cockpit", "public", "app.js");

/** Run the real app.js over a stub DOM and return the HTML that the eval view renders. */
async function renderEvals(blockingFail: string[]): Promise<string> {
  const els = new Map<string, Record<string, unknown>>();
  const el = (sel: string) => {
    if (!els.has(sel)) {
      els.set(sel, {
        innerHTML: "",
        value: "",
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {},
        appendChild() {},
      });
    }
    return els.get(sel)!;
  };
  const replies: Record<string, unknown> = {
    "/api/brain/files": { files: [] },
    "/api/ci-blocking": { blocking: ["GT-1"] },
    "/api/eval?level=2": { level: 2, green: blockingFail.length === 0, f1: 1, blockingFail, l1: [], l2: [], l3: null },
  };
  const ctx = vm.createContext({
    document: { querySelector: el, querySelectorAll: () => [] },
    fetch: async (url: string) => ({ ok: true, status: 200, json: async () => replies[url] }),
  }) as { loadEvals: () => Promise<void> };
  vm.runInContext(readFileSync(APP, "utf8"), ctx);
  await ctx.loadEvals();
  return String(el("#evals-body")["innerHTML"]);
}

describe("cockpit eval view: blocking failures", () => {
  it("shows a green none when no blocking task failed", async () => {
    expect(await renderEvals([])).toContain('blocking failures: <span class="green">none</span>');
  });

  it("shows the failed ids in red", async () => {
    expect(await renderEvals(["GT-3", "GT-5"])).toContain('blocking failures: <span class="red">GT-3, GT-5</span>');
  });
});
