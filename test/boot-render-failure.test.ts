/**
 * sandbox/boot.mjs must report a failed /ar/ render in the VM: the JSON, the log row and the note.
 * Offline: a stand-in `e2b` package in a temp folder. No sandbox is started and the key is a dummy.
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/boot.mjs", import.meta.url));
const FAKE_E2B = `const verdict = JSON.stringify({ pass: false, failures: [{ check: "plural", locale: "pl" }] });
export const Sandbox = {
  create: async () => ({
    sandboxId: "fake",
    files: { write: async () => {} },
    commands: {
      run: async (cmd) => {
        if (cmd.includes("render-ar")) {
          throw Object.assign(new Error("exit status 1"), { exitCode: 1, stdout: "", stderr: "plural is wrong" });
        }
        return { exitCode: 0, stdout: verdict, stderr: "" };
      },
    },
    kill: async () => {},
  }),
};
`;
let root = "";

function put(rel: string, content: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-boot-render-"));
  put("package.json", '{"type":"module"}');
  put("dist/cli/index.js", "");
  put("sandbox/render-ar.mjs", "");
  put("eval/fixtures/app/messages/ar.json", "{}");
  put("node_modules/commander/index.js", "");
  put("node_modules/e2b/package.json", '{"name":"e2b","type":"module","exports":"./index.js"}');
  put("node_modules/e2b/index.js", FAKE_E2B);
  copyFileSync(SCRIPT, join(root, "sandbox", "boot.mjs"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("writes the result and the note when the render exits non-zero in the VM", () => {
  const run = spawnSync(process.execPath, [join(root, "sandbox", "boot.mjs")], {
    encoding: "utf8",
    env: { ...process.env, E2B_API_KEY: "dummy", PARROT_RUNS_LOG: "" },
  });
  expect(run.status).toBe(1);
  expect(run.stderr).toContain("INVARIANT FAILED");
  expect(run.stderr).toContain("plural is wrong");
  expect(JSON.parse(run.stdout)).toMatchObject({ arRenderOk: false, invariantHeld: false });
  const row = JSON.parse(readFileSync(join(root, "logs", "runs.jsonl"), "utf8").trim());
  expect(row).toMatchObject({ verb: "sandbox-boot", arRenderOk: false });
});
