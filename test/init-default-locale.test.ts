// `parrot init` must not wire a default locale that has no catalog and is not in the locale list.
import { describe, it, expect, afterEach } from "vitest";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInit } from "../src/cli/commands/init.js";

const dir = mkdtempSync(join(tmpdir(), "parrot-init-"));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("init with a default locale outside the locale list", () => {
  it("refuses and writes nothing", () => {
    expect(() => runInit(dir, "next-intl", ["de", "fr"], "en")).toThrow(/default locale 'en'/);
    expect(existsSync(join(dir, "src"))).toBe(false);
    expect(existsSync(join(dir, "messages"))).toBe(false);
  });
});
