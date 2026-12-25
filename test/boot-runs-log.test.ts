/** sandbox/boot.mjs must write its row to PARROT_RUNS_LOG when that is set. Runs the free host path, no key. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/boot.mjs", import.meta.url));
const FAKE_CLI = `console.log(JSON.stringify({ pass: false, failures: [{ check: "plural", locale: "pl" }] }));
process.exitCode = 1;
`;
let root = "";

function put(rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-boot-log-"));
  put("bin/parrot", FAKE_CLI);
  put("dist/cli/index.js", "");
  put("sandbox/render-ar.mjs", "");
  copyFileSync(SCRIPT, join(root, "sandbox", "boot.mjs"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("writes the boot row to PARROT_RUNS_LOG and leaves logs/runs.jsonl alone", () => {
  const log = join(root, "elsewhere", "runs.jsonl");
  const run = spawnSync(process.execPath, [join(root, "sandbox", "boot.mjs")], {
    encoding: "utf8",
    env: { ...process.env, E2B_API_KEY: "", PARROT_RUNS_LOG: log },
  });
  expect(run.status).toBe(0);
  expect(existsSync(log)).toBe(true);
  expect(readFileSync(log, "utf8")).toContain("sandbox-boot");
  expect(existsSync(join(root, "logs", "runs.jsonl"))).toBe(false);
});
