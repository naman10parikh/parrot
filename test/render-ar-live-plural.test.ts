/**
 * sandbox/render-ar.mjs --mode live must check the Arabic plural in the served page, not only dir="rtl".
 * Offline: a stand-in `npx` that only sleeps, and a stubbed fetch. No Next, no port.
 */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/render-ar.mjs", import.meta.url));
const MESSAGE =
  "لديك {count, plural, zero {لا منتجات} one {منتج واحد} two {منتجان} few {# منتجات} many {# منتجًا} other {# منتج}} في سلتك";
let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-live-plural-"));
  for (const dir of ["sandbox", "bin", "eval/fixtures/app/messages"]) mkdirSync(join(root, dir), { recursive: true });
  copyFileSync(SCRIPT, join(root, "sandbox", "render-ar.mjs"));
  writeFileSync(join(root, "eval/fixtures/app/messages/ar.json"), JSON.stringify({ home: { cartSummary: MESSAGE } }));
  writeFileSync(join(root, "bin", "npx"), '#!/bin/sh\necho "$@" > "$0.args"\nexec sleep 10\n');
  chmodSync(join(root, "bin", "npx"), 0o755);
  writeFileSync(join(root, "stub.mjs"), "globalThis.fetch = async () => new Response(process.env.FAKE_HTML);\n");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function renderLive(text: string) {
  return spawnSync(
    process.execPath,
    ["--import", pathToFileURL(join(root, "stub.mjs")).href, join(root, "sandbox", "render-ar.mjs"), "--mode", "live"],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${join(root, "bin")}:${process.env["PATH"] ?? ""}`,
        FAKE_HTML: `<html lang="ar" dir="rtl"><body><p>${text}</p></body></html>`,
      },
    },
  );
}

it("fails when the right-to-left page does not show the Arabic plural", () => {
  const run = renderLive("You have 3 products in your cart");
  expect(run.status).toBe(1);
  expect(run.stderr).toContain("Arabic plural for 3");
}, 20_000);

it("starts a dev server that only this machine can reach", () => {
  renderLive("any page");
  expect(readFileSync(join(root, "bin", "npx.args"), "utf8")).toContain("next dev -H 127.0.0.1 ");
}, 20_000);

it("passes when the page shows the Arabic form for 3", () => {
  const run = renderLive(`لديك ${new Intl.NumberFormat("ar").format(3)} منتجات في سلتك`);
  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
}, 20_000);
