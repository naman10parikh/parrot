import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "parrot-check-enus-"));
  mkdirSync(join(dir, "messages"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function incomplete(catalogs: Record<string, Record<string, string>>): (string | undefined)[] {
  for (const [loc, messages] of Object.entries(catalogs)) {
    writeFileSync(join(dir, "messages", `${loc}.json`), JSON.stringify(messages));
  }
  return runCheck(dir, []).failures.filter((f) => f.check === "key-completeness").map((f) => f.locale);
}

describe("runCheck when English is a regional locale", () => {
  it("reports the key that de-DE lacks", () => {
    expect(incomplete({ "en-US": { title: "Hi", cta: "Buy" }, "de-DE": { title: "Hallo" } })).toEqual(["de-DE"]);
  });

  it("still reports the key that en-US lacks when de-DE is the fuller catalog", () => {
    expect(incomplete({ "en-US": { title: "Hi" }, "de-DE": { title: "Hallo", cta: "Kaufen" } })).toEqual(["en-US"]);
  });

  it("does not let a thin en-GB hide a gap against the full en-US", () => {
    const failed = incomplete({ "en-GB": { title: "Hi" }, "en-US": { title: "Hi", cta: "Buy" }, "fr-FR": { title: "Salut" } });
    expect(failed).toEqual(["en-GB", "fr-FR"]);
  });

  it("says so when only English was checked", () => {
    incomplete({ en: { title: "Hi" }, "en-GB": { title: "Hi" } });
    expect(runCheck(dir, []).warnings.join()).toContain("only English was checked");
    incomplete({ pl: { title: "Hej" } });
    expect(runCheck(dir, []).warnings.join()).not.toContain("only English");
  });
});
