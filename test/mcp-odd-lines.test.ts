/** The MCP server must answer an odd line and go on, and must not cut a message in two. */
import { describe, expect, it } from "vitest";
import { PassThrough } from "node:stream";
import { serveStdio, type JsonRpcResponse } from "../src/mcp/jsonrpc.js";
import { METHODS } from "../src/mcp/server.js";

/** Send these lines to the server as one stream; return its answers. */
async function talk(...lines: string[]): Promise<JsonRpcResponse[]> {
  const [input, output, answers] = [new PassThrough(), new PassThrough(), [] as JsonRpcResponse[]];
  output.on("data", (d) => answers.push(JSON.parse(String(d)) as JsonRpcResponse));
  serveStdio(METHODS, input, output);
  input.end(lines.join("\n") + "\n");
  await new Promise((done) => setTimeout(done, 50));
  return answers;
}
const ping = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
const call = (name: string, args: object) => JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: args } });

describe("MCP server: odd lines", () => {
  it.each(["null", "5", '"text"', "[]"])("answers %s with an invalid request error, then the next request", async (line) => {
    const answers = await talk(line, ping);
    expect(answers).toHaveLength(2);
    expect(answers.find((a) => a.id === null)?.error?.code).toBe(-32600);
    expect(answers.find((a) => a.id === 1)?.result).toEqual({});
  });

  it("gives a notification no answer", async () => {
    const cancelled = JSON.stringify({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } });
    expect(await talk(cancelled, ping)).toEqual([{ jsonrpc: "2.0", id: 1, result: {} }]);
  });

  it.each(["\u{2028}", "\u{2029}"])("answers a message with a Unicode line break in its text", async (br) => {
    const answers = await talk(call("parrot_icu", { message: "Hello" + br + "World" }));
    expect(answers.map((a) => [a.id, a.error])).toEqual([[7, undefined]]);
    expect(JSON.stringify(answers[0]?.result)).toContain('\\"valid\\": true');
  });

  it.each(["constructor", "toString"])("does not know a method or a tool called %s", async (name) => {
    const [method] = await talk(JSON.stringify({ jsonrpc: "2.0", id: 1, method: name }));
    expect(method?.error?.code).toBe(-32601);
    const [tool] = await talk(call(name, {}));
    expect(tool?.result).toMatchObject({ isError: true, content: [{ text: "unknown tool: " + name }] });
  });
});
