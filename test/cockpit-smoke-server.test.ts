/**
 * scripts/cockpit-smoke.mjs must test the server it started. Here that server exits at once, as it does when its port
 * is taken, while a healthy server answers every request. The smoke must fail. No port is opened: fetch is a stub.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SMOKE = fileURLToPath(new URL("../scripts/cockpit-smoke.mjs", import.meta.url));
let dir = "";

function put(path: string, content: string): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "parrot-smoke-server-"));
  put("scripts/cockpit-smoke.mjs", readFileSync(SMOKE, "utf8"));
  put(
    "cockpit/server.mjs",
    'import { writeFileSync } from "node:fs";\n' +
      'writeFileSync("port.txt", process.argv[process.argv.indexOf("--port") + 1]);\n' +
      "process.exit(1);\n",
  );
  // The process id 6 gave the old port range its clash with the dev cockpit (7793 + 6 = 7799).
  put(
    "preload.cjs",
    'Object.defineProperty(process, "pid", { value: 6 });\n' +
      'const body = { files: ["a", "b", "c", "d", "e", "f"], markdown: "x".repeat(200), hits: [{ heading: "h" }], aggregate: { total: 0 }, l1: [1, 2, 3] };\n' +
      "const li = [\"منتج واحد\", \"منتجان\", \"6 منتجات\"].map((t) => `<li class=\"ar-plural\">${t}</li>`).join(\"\");\n" +
      "const html = `<html lang=\"ar\" dir=\"rtl\">${li}</html>`;\n" +
      "globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => body, text: async () => html });\n",
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("cockpit-smoke tests its own server", () => {
  it("fails when its server exits, and never picks the dev cockpit port", () => {
    const r = spawnSync(process.execPath, ["-r", join(dir, "preload.cjs"), join(dir, "scripts", "cockpit-smoke.mjs")], {
      encoding: "utf8",
      timeout: 20_000,
    });
    expect(r.stderr).toContain("cockpit server exited");
    expect(r.status).toBe(1);
    expect(readFileSync(join(dir, "port.txt"), "utf8")).not.toBe("7799");
  }, 30_000);
});
