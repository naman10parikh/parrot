/** The cockpit must refuse a dir it will not run, never check the fixture in its place. */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TMP = mkdtempSync(join(tmpdir(), "parrot-cockpit-"));
let srv: ChildProcess;
let base = "";

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  // A temp run log, so the tracked logs/runs.jsonl stays clean.
  const env = { ...process.env, PARROT_RUNS_LOG: join(TMP, "runs.jsonl") };
  srv = spawn(process.execPath, ["cockpit/server.mjs", "--port", String(port)], { cwd: ROOT, env });
  await new Promise<void>((resolve, reject) => {
    srv.stdout?.once("data", () => resolve());
    srv.once("exit", (code) => reject(new Error(`cockpit exited ${code}`)));
  });
});
afterAll(() => {
  srv?.kill();
  rmSync(TMP, { recursive: true, force: true });
});

describe("cockpit POST /api/action check", () => {
  it("refuses a path with a space instead of checking the fixture", async () => {
    const r = await fetch(base + "/api/action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "check", dir: "/tmp/My App" }),
    });
    const data = (await r.json()) as { error?: string; dir?: string };
    expect(r.status).toBe(400);
    expect(data.error).toContain("dir not checked");
    expect(data.dir).toBeUndefined();
  });
});
