/**
 * sandbox/boot.mjs must not upload the fixture's installed node_modules or its .next build.
 * Offline: a stand-in `e2b` package in a temp folder. No sandbox is started and the key is a dummy.
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/boot.mjs", import.meta.url));
const FAKE_E2B = `import { appendFileSync } from "node:fs";
const verdict = JSON.stringify({ pass: false, failures: [{ check: "plural", locale: "pl" }] });
export const Sandbox = {
  create: async () => ({
    sandboxId: "fake",
    files: { write: async (path) => appendFileSync(process.env.UPLOADS, path + "\\n") },
    commands: { run: async () => ({ exitCode: 0, stdout: verdict, stderr: "" }) },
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
  root = mkdtempSync(join(tmpdir(), "parrot-boot-copy-"));
  put("package.json", '{"type":"module"}');
  put("dist/cli/index.js", "");
  put("sandbox/render-ar.mjs", "");
  put("eval/fixtures/app/messages/ar.json", "{}");
  put("eval/fixtures/app/node_modules/next/index.js", "");
  put("eval/fixtures/app/.next/build.js", "");
  put("node_modules/commander/index.js", "");
  put("node_modules/e2b/package.json", '{"name":"e2b","type":"module","exports":"./index.js"}');
  put("node_modules/e2b/index.js", FAKE_E2B);
  copyFileSync(SCRIPT, join(root, "sandbox", "boot.mjs"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("uploads the fixture sources and commander, not the installed packages", () => {
  const uploads = join(root, "uploads.txt");
  const run = spawnSync(process.execPath, [join(root, "sandbox", "boot.mjs")], {
    encoding: "utf8",
    env: { ...process.env, E2B_API_KEY: "dummy", PARROT_RUNS_LOG: "", UPLOADS: uploads },
  });
  expect(run.status).toBe(0);
  const paths = readFileSync(uploads, "utf8").trim().split("\n");
  expect(paths).toContain("/home/user/parrot/eval/fixtures/app/messages/ar.json");
  expect(paths).toContain("/home/user/parrot/node_modules/commander/index.js");
  expect(paths.filter((p) => p.startsWith("/home/user/parrot/eval/fixtures/app/node_modules/"))).toEqual([]);
  expect(paths.filter((p) => p.includes("/.next/"))).toEqual([]);
});
