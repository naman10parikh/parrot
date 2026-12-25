/**
 * sandbox/render-ar.mjs --mode live must stop the dev server it started, also when the proof fails.
 * Offline: a stand-in `npx` that only sleeps, and a stubbed fetch. No Next, no port.
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/render-ar.mjs", import.meta.url));
let root = "";
let pidFile = "";

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-live-cleanup-"));
  pidFile = join(root, "server.pid");
  for (const dir of ["sandbox", "bin", "eval/fixtures/app"]) mkdirSync(join(root, dir), { recursive: true });
  copyFileSync(SCRIPT, join(root, "sandbox", "render-ar.mjs"));
  writeFileSync(join(root, "bin", "npx"), '#!/bin/sh\necho $$ > "$PID_FILE"\nexec sleep 30\n');
  chmodSync(join(root, "bin", "npx"), 0o755);
  writeFileSync(join(root, "stub.mjs"), "globalThis.fetch = async () => new Response(process.env.FAKE_HTML);\n");
});

afterEach(() => {
  if (existsSync(pidFile)) {
    const pid = Number(readFileSync(pidFile, "utf8"));
    if (pid > 0 && alive(pid)) process.kill(pid, "SIGKILL");
  }
  rmSync(root, { recursive: true, force: true });
});

it("stops the dev server when the live proof fails", async () => {
  const run = spawnSync(
    process.execPath,
    ["--import", pathToFileURL(join(root, "stub.mjs")).href, join(root, "sandbox", "render-ar.mjs"), "--mode", "live"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${join(root, "bin")}:${process.env["PATH"] ?? ""}`,
        PID_FILE: pidFile,
        FAKE_HTML: '<html lang="ar" dir="ltr"></html>',
      },
    },
  );
  expect(run.status).toBe(1);
  expect(run.stderr).toContain('did not contain <html dir="rtl">');

  const pid = Number(readFileSync(pidFile, "utf8"));
  expect(pid).toBeGreaterThan(0);
  for (let i = 0; i < 30 && alive(pid); i++) await new Promise((r) => setTimeout(r, 100));
  expect(alive(pid)).toBe(false);
}, 20_000);
