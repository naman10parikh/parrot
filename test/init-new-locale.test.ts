import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInit } from "../src/cli/commands/init.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "parrot-init-again-"));
  runInit(dir, "next-intl", ["en", "pl"], "en");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runInit, second run on a wired app", () => {
  it("refuses a locale that the existing routing file does not list, and writes nothing", () => {
    expect(() => runInit(dir, "next-intl", ["en", "pl", "ar"], "en")).toThrow(/does not list \[ar\].*it lists \(en,pl\)/);
    expect(existsSync(join(dir, "messages", "ar.json"))).toBe(false);
  });

  it("seeds the new locale once the routing file lists it", () => {
    const routing = join(dir, "src", "i18n", "routing.ts");
    writeFileSync(routing, readFileSync(routing, "utf8").replace('["en","pl"]', '["en", "pl", "ar"]'));
    runInit(dir, "next-intl", ["en", "pl", "ar"], "en");
    expect(existsSync(join(dir, "messages", "ar.json"))).toBe(true);
  });

  it("is still a no-op for the same locales", () => {
    expect(runInit(dir, "next-intl", ["en", "pl"], "en").filesWritten).toEqual([]);
  });
});
