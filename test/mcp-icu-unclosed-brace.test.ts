/** parrot_icu must not call a message valid when a brace is never closed. */
import { describe, it, expect } from "vitest";
import { handleLine, type JsonRpcResponse } from "../src/mcp/jsonrpc.js";
import { METHODS } from "../src/mcp/server.js";

async function icu(message: string): Promise<{ isError?: boolean; valid: boolean }> {
  const out: JsonRpcResponse[] = [];
  const params = { name: "parrot_icu", arguments: { message, locale: "en" } };
  await handleLine(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params }), METHODS, (r) => out.push(r));
  const result = out[0]?.result as { isError?: boolean; content: { text: string }[] };
  return { isError: result.isError, valid: JSON.parse(result.content[0]?.text ?? "{}").valid };
}

describe("parrot_icu: unclosed braces", () => {
  it("rejects an argument or a plural that is never closed", async () => {
    for (const message of ["Hello {name", "{count, plural, one {# item} other {# items}"]) {
      expect(await icu(message)).toEqual({ isError: true, valid: false });
    }
  });

  it("accepts closed braces and quoted literal braces", async () => {
    for (const message of ["Hello {name}", "{count, plural, one {# item} other {# items}}", "Type '{' to open"]) {
      expect((await icu(message)).valid).toBe(true);
    }
  });
});
