/** The string gate hook must block a key typed into .mcp.json, also as the default of a variable. */
import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HOOK = fileURLToPath(new URL("../.claude/hooks/i18n-string-gate.js", import.meta.url));

it.each([
  ["\${GITHUB_TOKEN}", 0],
  ["\${GITHUB_TOKEN:-}", 0],
  ["typed-in-key", 2],
  ["\${GITHUB_TOKEN:-typed-in-key}", 2],
  ["\${PREFIX}typed-in-key\${SUFFIX}", 2],
])("a write of the value %s exits %i", (value, status) => {
  const content = JSON.stringify({ mcpServers: { github: { command: "npx", env: { GITHUB_TOKEN: value } } } });
  const input = JSON.stringify({ tool_name: "Write", tool_input: { file_path: "/x/.mcp.json", content } });
  expect(spawnSync(process.execPath, [HOOK], { input }).status).toBe(status);
});

it.each([
  [{ url: "https://mcp.example.com", headers: { Authorization: "Bearer typed-in-key" } }, 2],
  [{ url: "https://mcp.example.com", headers: { Authorization: "Bearer \${TOKEN}" } }, 0],
  [{ command: "npx", args: ["-y", "some-mcp", "--api-key", "typed-in-key"] }, 2],
  [{ url: "https://mcp.example.com/sse?api_key=typed-in-key" }, 2],
])("a write of the server %j exits %i", (server, status) => {
  const content = JSON.stringify({ mcpServers: { x: server } });
  const input = JSON.stringify({ tool_name: "Write", tool_input: { file_path: "/x/.mcp.json", content } });
  expect(spawnSync(process.execPath, [HOOK], { input }).status).toBe(status);
});

it("blocks a key typed into headers, args or url wherever it stands, and never a reference or a plain setting", () => {
  // The hook runs as soon as it is loaded, so its function is taken from the source.
  const source = readFileSync(HOOK, "utf8").replace(/^#!.*/, "");
  const find = new Function(source.replace(/main\(\);\s*$/, "return firstLiteralSecretInMcp;"))() as (content: string) => unknown;
  let seed = 20261228; // seeded, so a failure repeats
  const int = (n: number): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    const t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)] as T;
  const ref = () => "\${" + pick(["VAR", "A_1", "GITHUB_TOKEN"]) + pick(["", ":-"]) + "}";
  const typed = () => {
    const raw = Array.from({ length: 6 + int(30) }, () => pick([..."Zq7_9x"])).join("");
    return pick([raw, "\${VAR:-" + raw + "}", ref() + raw, raw + ref()]);
  };
  const shape = () => pick(["sk-ant-", "ghp_", "github_pat_", "AIza"]) + "a1B2".repeat(9);
  // Each makes a server around one value: a reference must pass, a typed key must not.
  const PLACES: ((value: string) => object)[] = [
    (v) => ({ url: "https://x.test/mcp", headers: { [pick(["Authorization", "authorization", "Proxy-Authorization"])]: pick(["Bearer ", "bearer ", "Basic ", ""]) + v } }),
    (v) => ({ url: "https://x.test/mcp", headers: { Accept: "text/plain", [pick(["X-API-Key", "x-auth", "Cookie", "PRIVATE-TOKEN", "X-Api-Key-2"])]: v } }),
    (v) => ({ command: "npx", args: ["-y", "x-mcp", pick(["--api-key", "--token", "--access-token", "--password", "--client-secret", "--key"]), v] }),
    (v) => ({ command: "npx", args: ["x-mcp", pick(["--api-key=", "--token=", "--auth_token=", "--key="]) + v, "--port", "80"] }),
    (v) => ({ command: "docker", args: ["run", "-e", pick(["GITHUB_TOKEN=", "OPENAI_API_KEY=", "STRIPE_KEY=", "DB_PASSWORD="]) + v, "image"] }),
    (v) => ({ command: "npx", args: ["mcp-remote", "https://x.test", "--header", pick(["Authorization: Bearer ", "X-Api-Key:"]) + v] }),
    (v) => ({ url: "https://x.test/sse?" + pick(["", "v=2&"]) + pick(["api_key=", "token=", "key=", "access_token="]) + v + pick(["", "&mode=1"]) }),
    (v) => ({ url: "https://me:" + v + "@x.test/mcp" }),
    (v) => ({ command: "npx", args: ["pg-mcp", "postgres://me:" + v + "@db.test:5432/app"] }),
  ];
  const PLAIN = [
    { command: "npx", args: ["-y", "-p", "github:someone/tool", "tool-mcp"] },
    { command: "node", args: ["./dist/server.js", "--api-version", "2", "--max-tokens", "4000", "--primary-key", "id"] },
    { command: "npx", args: ["x-mcp", "--token-file", "./token.txt", "--private-key", "./key.pem", "--token", "--verbose"] },
    { command: "docker", args: ["run", "-e", "GITHUB_TOKEN", "-e", "LOG=info", "image"] },
    { url: "https://x.test:8443/mcp?version=2&keyboard=us#token", headers: { "Content-Type": "application/json", "X-Region": "eu", "X-GitHub-Api-Version": "2022-11-28" } },
    { command: "npx", args: ["mcp-remote", "https://x.test", "--header", "X-Api-Version: 2"] },
    { type: "sse", url: "http://localhost:3000/a@b/c:d" },
  ];
  for (let i = 0; i < 2000; i++) {
    const [bad, place] = [int(2) === 0, pick(PLACES)];
    const target = int(4) === 0 ? (bad ? pick([{ url: "https://x.test/" + shape() }, { command: "x", args: [shape()] }, { url: "https://x.test/mcp", headers: { "X-Client": shape() } }, { command: "x", env: { OPENAI: shape() } }]) : pick(PLAIN)) : place(bad ? typed() : ref());
    const servers = { a: pick(PLAIN), target, z: pick(PLAIN) };
    const content = JSON.stringify({ mcpServers: servers });
    const hit = find(content) as { server: string } | null;
    expect(hit && hit.server, content).toBe(bad ? "target" : null);
  }
});
