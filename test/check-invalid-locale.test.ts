// `parrot check` must return a verdict, not crash, when a catalog file name is not a valid locale tag.
import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";
import { inspectIcu } from "../src/lib/icu-parse.js";

const dir = mkdtempSync(join(tmpdir(), "parrot-locale-"));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("check with an underscore locale file (pt_BR.json)", () => {
  it("fails the gate with a named reason instead of throwing", () => {
    const catalog = JSON.stringify({ cart: "{count, plural, one {# item} other {# items}}" });
    mkdirSync(join(dir, "messages"), { recursive: true });
    writeFileSync(join(dir, "messages", "en.json"), catalog);
    writeFileSync(join(dir, "messages", "pt_BR.json"), catalog);

    const result = runCheck(dir, []);
    expect(result.pass).toBe(false);
    expect(result.failures.some((f) => f.check === "plural" && f.locale === "pt_BR")).toBe(true);
    expect(result.failures.some((f) => f.check === "hreflang" && f.locale === "pt_BR")).toBe(true);
  });

  it.each([
    ["en.old", "hreflang"], // not a language tag at all
    ["pl_PL", "plural"], // the plurals of an underscore code are still checked
  ])("reports '%s' in the %s leg", (code, check) => {
    mkdirSync(join(dir, "messages"), { recursive: true });
    writeFileSync(
      join(dir, "messages", `${code}.json`),
      JSON.stringify({ cart: "{count, plural, one {# item} other {# items}}" }),
    );
    const result = runCheck(dir, []);
    expect(result.pass).toBe(false);
    expect(result.failures.some((f) => f.check === check && f.locale === code)).toBe(true);
  });

  it("inspectIcu, called directly as parrot_icu does, warns about the tag instead of throwing", () => {
    const p6 = inspectIcu("{n, plural, one {#} other {#}}", "pt_BR").warnings.filter((w) => w.pitfall === "P6");
    expect(p6).toHaveLength(1);
    expect(p6[0]?.message).toMatch(/not a valid locale tag/);
  });
});
