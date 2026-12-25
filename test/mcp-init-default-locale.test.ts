// parrot_init must never write a default locale that the app does not have.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { METHODS } from "../src/mcp/server.js";

type ToolResult = { isError?: boolean; content: { text: string }[] };

async function init(args: Record<string, unknown>): Promise<ToolResult> {
  return (await METHODS["tools/call"]!({ name: "parrot_init", arguments: args })) as ToolResult;
}

describe("parrot_init default locale", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "parrot-init-"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("uses the first locale when en is not listed", async () => {
    const res = await init({ dir: root, locales: ["de", "fr"] });
    expect(res.isError).toBeUndefined();
    expect(readFileSync(join(root, "src/i18n/routing.ts"), "utf8")).toContain('defaultLocale: "de"');
  });

  it("keeps en when it is listed", async () => {
    await init({ dir: root, locales: ["pl", "en"] });
    expect(readFileSync(join(root, "src/i18n/routing.ts"), "utf8")).toContain('defaultLocale: "en"');
  });

  it("refuses a default that is not listed, and writes nothing", async () => {
    const res = await init({ dir: root, locales: ["en", "pl"], defaultLocale: "de" });
    expect(res.isError).toBe(true);
    expect(existsSync(join(root, "src"))).toBe(false);
  });
});
