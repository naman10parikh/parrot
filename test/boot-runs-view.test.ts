/** A sandbox/boot.mjs row must be named and counted by scripts/runs-view.mjs. Runs the free host path, no key. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/boot.mjs", import.meta.url));
const RUNS_VIEW = fileURLToPath(new URL("../scripts/runs-view.mjs", import.meta.url));
const FAKE_CLI = `console.log(JSON.stringify({ pass: false, failures: [{ check: "plural", locale: "pl" }] }));
process.exitCode = 1;
`;
let root = "";

function put(rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-boot-view-"));
  put("bin/parrot", FAKE_CLI);
  put("dist/cli/index.js", "");
  put("sandbox/render-ar.mjs", "");
  copyFileSync(SCRIPT, join(root, "sandbox", "boot.mjs"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("shows a passing boot as sandbox-boot with one pass", () => {
  const boot = spawnSync(process.execPath, [join(root, "sandbox", "boot.mjs")], {
    encoding: "utf8",
    env: { ...process.env, E2B_API_KEY: "", PARROT_RUNS_LOG: "" },
  });
  expect(boot.status).toBe(0);

  const log = join(root, "logs", "runs.jsonl");
  const view = spawnSync(process.execPath, [RUNS_VIEW, "--json", "--file", log], { encoding: "utf8" });
  const { commands } = JSON.parse(view.stdout);
  expect(commands).toHaveLength(1);
  expect(commands[0]).toMatchObject({ cmd: "sandbox-boot", count: 1, pass: 1, fail: 0 });
  expect(commands[0].p50_ms).toBeGreaterThan(0);
});
