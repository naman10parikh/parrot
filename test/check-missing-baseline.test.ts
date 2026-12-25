// The key-completeness leg must fail when a requested locale has no catalog, also when it is the baseline.
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";

describe("check: missing baseline catalog (O22)", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "parrot-check-"));
    mkdirSync(join(dir, "messages"));
    writeFileSync(join(dir, "messages", "pl.json"), JSON.stringify({ home: { title: "Witaj" } }));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it.each(["en", "de"])("fails when the first requested locale '%s' has no catalog", (missing) => {
    const r = runCheck(dir, [missing, "pl"]);
    expect(r.pass).toBe(false);
    expect(r.failures.some((f) => f.check === "key-completeness" && f.locale === missing)).toBe(true);
  });

  it("still passes when every requested catalog exists", () => {
    expect(runCheck(dir, ["pl"]).pass).toBe(true);
  });
});
