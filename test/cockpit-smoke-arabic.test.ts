/**
 * The Arabic proof in scripts/cockpit-smoke.mjs must fail when the plurals or the fixture layout are broken. Runs a copy
 * of the smoke with the real sandbox/render-ar.mjs and the real fixture. No port is opened: fetch is a stub.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LAYOUT = "eval/fixtures/app/src/app/[locale]/layout.tsx";
const GOOD = ["منتج واحد", "منتجان", "6 منتجات"];
let dir = "";

function put(path: string, content: string): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function smoke(plurals: string[]) {
  const li = plurals.map((t) => `<li class="ar-plural">${t}</li>`).join("");
  return spawnSync(process.execPath, ["-r", join(dir, "preload.cjs"), join(dir, "scripts", "cockpit-smoke.mjs")], {
    encoding: "utf8",
    env: { ...process.env, AR_HTML: `<html lang="ar" dir="rtl">${li}</html>` },
    timeout: 20_000,
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "parrot-smoke-ar-"));
  for (const f of ["scripts/cockpit-smoke.mjs", "sandbox/render-ar.mjs", "eval/fixtures/app/messages/ar.json", LAYOUT]) {
    put(f, readFileSync(join(ROOT, f), "utf8"));
  }
  put("cockpit/server.mjs", 'console.log("parrot cockpit");\nsetInterval(() => {}, 1000);\n');
  put(
    "preload.cjs",
    'const body = { files: ["a", "b", "c", "d", "e", "f"], markdown: "x".repeat(200), hits: [{ heading: "h" }], aggregate: { total: 0 }, l1: [1, 2, 3] };\n' +
      "globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => body, text: async () => process.env.AR_HTML });\n",
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("cockpit-smoke Arabic proof", () => {
  it("passes on three Arabic forms and the real fixture layout", () => {
    expect(smoke(GOOD).status).toBe(0);
  }, 30_000);

  it.each([
    ["one form with three numbers", ["1 منتج", "2 منتج", "6 منتج"]],
    ["English text", ["one item", "a pair of items", "6 items"]],
  ])("fails on %s", (_name, plurals) => {
    const r = smoke(plurals);
    expect(r.stderr).toContain("DISTINCT per category");
    expect(r.status).toBe(1);
  }, 30_000);

  it("fails when the fixture layout does not set dir", () => {
    const src = readFileSync(join(ROOT, LAYOUT), "utf8");
    const broken = src.replace(" dir={dir}", "");
    expect(broken).not.toBe(src);
    put(LAYOUT, broken);
    const r = smoke(GOOD);
    expect(r.stderr).toContain("fixture layout");
    expect(r.status).toBe(1);
  }, 30_000);
});
