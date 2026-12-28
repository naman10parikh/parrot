/** The string gate hook must block a key typed into .mcp.json, also as the default of a variable. */
import { expect, it } from "vitest";
import { spawnSync } from "node:child_process";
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
