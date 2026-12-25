import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const LAYOUT = join("eval", "fixtures", "app", "src", "app", "[locale]", "layout.tsx");
const CATALOG = join("eval", "fixtures", "app", "messages", "ar.json");
const SCRIPT = join("sandbox", "render-ar.mjs");
let root = "";

afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Run the local proof on a copy of the fixture whose layout had `from` replaced by `to`. */
function proofWith(from: string, to: string): number | null {
  root = mkdtempSync(join(tmpdir(), "parrot-layout-"));
  for (const rel of [LAYOUT, CATALOG, SCRIPT]) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    cpSync(join(REPO, rel), join(root, rel));
  }
  const src = readFileSync(join(root, LAYOUT), "utf8");
  expect(src).toContain(from);
  writeFileSync(join(root, LAYOUT), src.replace(from, to));
  return spawnSync("node", [join(root, SCRIPT), "--mode", "local"], { encoding: "utf8" }).status;
}

const TERNARY = 'RTL_LOCALES.has(locale.split("-")[0] ?? locale) ? "rtl" : "ltr"';

describe("render-ar --mode local: the layout check", () => {
  it("passes the generated layout", () => {
    expect(proofWith(TERNARY, TERNARY)).toBe(0);
  });

  it("fails a layout that always sets ltr", () => {
    expect(proofWith(TERNARY, '"ltr"')).toBe(1);
  });

  it("fails a layout whose <html> tag has no dir", () => {
    expect(proofWith("<html lang={locale} dir={dir}>", "<html lang={locale}>")).toBe(1);
  });
});
