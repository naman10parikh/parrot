#!/usr/bin/env node
// scripts/cockpit-smoke.mjs — the DETERMINISTIC $0, chromium-free cockpit merge gate (G2).
//
// Boots cockpit/server.mjs on an ephemeral port, asserts the 4 view APIs return REAL data, and asserts
// the /ar-proof render is `<html dir="rtl">` with 3 DISTINCT Arabic plural strings (parrot's load-bearing
// RTL coverage proof — O11/O23). Exits non-zero on any failure. This is the merge gate that runs in CI on
// every push (no browser, no install, no build — pure Node stdlib + global fetch). The real-browser layer
// is test/e2e/cockpit.spec.ts (chromium-gated, best-effort in CI).
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const PORT = 7800 + (process.pid % 200); // starts above the dev cockpit's :7799
const BASE = `http://127.0.0.1:${PORT}`; // the address the server binds

const fails = [];
function ok(cond, label) {
  if (!cond) fails.push(label);
  else console.log(`  ✓ ${label}`);
}
async function getJson(path) {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  return r.json();
}
async function getText(path) {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`${path} → HTTP ${r.status}`);
  return r.text();
}

const srv = spawn("node", ["cockpit/server.mjs", "--port", String(PORT)], { cwd: ROOT });
srv.on("error", (e) => {
  console.error("server spawn failed:", e);
  process.exit(1);
});
function done(code) {
  try {
    srv.kill();
  } catch {
    /* already gone */
  }
  process.exit(code);
}

// Wait for the line our own server prints once it holds the port. An answer on the port is not enough: when our
// server cannot start, that answer comes from another server.
function waitUp(ms = 10_000) {
  return new Promise((resolve, reject) => {
    let out = "";
    srv.stdout.on("data", (d) => {
      out += d;
      if (out.includes("parrot cockpit")) resolve();
    });
    srv.on("exit", (code) => reject(new Error(`cockpit server exited (code ${code}) before it served ${BASE}`)));
    setTimeout(() => reject(new Error("cockpit did not come up on " + BASE)), ms);
  });
}

try {
  await waitUp();

  // view 1 — brain browser
  const files = await getJson("/api/brain/files");
  ok(Array.isArray(files.files) && files.files.length === 6, "brain: exactly 6 brain files listed");
  const one = await getJson("/api/brain/file?name=" + encodeURIComponent(files.files[0]));
  ok(typeof one.markdown === "string" && one.markdown.length > 100, "brain: a file renders real markdown");
  const search = await getJson("/api/brain?q=polish+plural");
  ok(Array.isArray(search.hits) && search.hits.length >= 1 && !!search.hits[0].heading, "brain: BM25 search returns a cited hit");

  // view 2 — run log
  const runs = await getJson("/api/runs");
  ok(runs.aggregate && typeof runs.aggregate.total === "number", "runs: aggregate is valid JSON with a numeric total");

  // view 3 — eval scores (L1 is the $0/no-build structural floor)
  const ev = await getJson("/api/eval?level=1");
  ok(Array.isArray(ev.l1) && ev.l1.length >= 3, "eval: L1 structural assertions present");

  // view 4 + the LOAD-BEARING coverage proof — /ar-proof render
  const ar = await getText("/ar-proof");
  ok(/<html[^>]+dir="rtl"/.test(ar), 'ar-proof: the page is served with <html dir="rtl">');
  // The server writes that dir itself, so the fixture's layout needs its own check.
  const layout = spawnSync("node", ["sandbox/render-ar.mjs", "--mode", "local"], { cwd: ROOT, encoding: "utf8" });
  ok(layout.status === 0, `ar-proof: the fixture layout sets dir="rtl" for ar ${(layout.stderr || "").trim()}`.trim());
  const plurals = [...ar.matchAll(/<li[^>]*class="ar-plural"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1].trim());
  ok(plurals.length === 3, "ar-proof: 3 CLDR plural categories rendered");
  // Compare without the count: "1 x" and "2 x" are one form.
  const forms = [...new Set(plurals.map((p) => p.replace(/\p{N}+/gu, "").trim()))];
  ok(
    forms.length === 3 && forms.every((f) => /\p{Script=Arabic}/u.test(f)),
    "ar-proof: the plurals are DISTINCT per category (not the English fallback)",
  );

  if (fails.length) {
    console.error(`\ncockpit-smoke FAILED (${fails.length}):`);
    fails.forEach((f) => console.error("  ✗ " + f));
    done(1);
  }
  console.log("\ncockpit-smoke GREEN — 4 views + RTL coverage proof all serve real data ($0, no chromium).");
  done(0);
} catch (e) {
  console.error("cockpit-smoke ERROR:", e instanceof Error ? e.message : String(e));
  done(1);
}
