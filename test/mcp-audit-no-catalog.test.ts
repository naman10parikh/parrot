/** With no locales argument and no catalog found, the two audits checked nothing, so they must not pass. */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleLine, type JsonRpcResponse } from "../src/mcp/jsonrpc.js";
import { METHODS } from "../src/mcp/server.js";

async function call(name: string, args: Record<string, unknown>): Promise<{ isError?: boolean; pass: boolean; text: string }> {
  const out: JsonRpcResponse[] = [];
  const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  await handleLine(line, METHODS, (r) => out.push(r));
  const result = out[0]?.result as { isError?: boolean; content: { text: string }[] };
  const text = result.content[0]?.text ?? "{}";
  return { isError: result.isError, pass: JSON.parse(text).pass, text };
}

describe("MCP audits on an app whose catalogs are not found", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "parrot-no-catalog-"));
    mkdirSync(join(dir, "public", "locales"), { recursive: true });
    writeFileSync(join(dir, "public", "locales", "en-uk.json"), JSON.stringify({ title: "Hi" }));
    writeFileSync(join(dir, "public", "locales", "ar.json"), JSON.stringify({ title: "Hi" }));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  for (const name of ["parrot_hreflang", "parrot_rtl_audit"]) {
    it(`${name} fails and says no catalog was found`, async () => {
      const res = await call(name, { dir });
      expect(res.pass).toBe(false);
      expect(res.isError).toBe(true);
      expect(res.text).toMatch(/no message catalog found/);
    });
  }

  it("parrot_hreflang still passes when valid codes are given by hand", async () => {
    expect((await call("parrot_hreflang", { dir, locales: ["en-GB", "ar"] })).pass).toBe(true);
  });
});
