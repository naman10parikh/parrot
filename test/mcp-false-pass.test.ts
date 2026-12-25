// The MCP audits must not report a clean result for an app they could not read.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { METHODS } from "../src/mcp/server.js";

type ToolResult = { isError?: boolean; content: { text: string }[] };

async function call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  return (await METHODS["tools/call"]!({ name, arguments: args })) as ToolResult;
}

describe("parrot MCP server: no false pass on an app it could not read", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "parrot-false-pass-"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it.each(["parrot_rtl_audit", "parrot_hreflang"])("%s fails when the folder does not exist", async (tool) => {
    const res = await call(tool, { dir: join(root, "missing"), locales: ["es-la", "ar"] });
    expect(res.isError).toBe(true);
    expect((JSON.parse(res.content[0]!.text) as { pass: boolean }).pass).toBe(false);
  });

  it("parrot_extract fails when the folder does not exist", async () => {
    const res = await call("parrot_extract", { dir: join(root, "missing") });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toMatch(/does not exist/);
  });

  it("parrot_rtl_audit fails when the Arabic catalog cannot be read", async () => {
    mkdirSync(join(root, "messages"));
    writeFileSync(join(root, "messages", "en.json"), "{}");
    writeFileSync(join(root, "messages", "ar.json"), "{ broken");
    const res = await call("parrot_rtl_audit", { dir: root });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toMatch(/ar\.json/);
  });

  it("a readable English-only app still passes", async () => {
    mkdirSync(join(root, "messages"));
    writeFileSync(join(root, "messages", "en.json"), "{}");
    expect((await call("parrot_rtl_audit", { dir: root })).isError).toBeUndefined();
    expect((await call("parrot_hreflang", { dir: root })).isError).toBeUndefined();
  });
});
