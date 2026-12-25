/** sandbox/render-ar.mjs must fail when ar.json has no form for a category that the proof renders. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../sandbox/render-ar.mjs", import.meta.url));
const LAYOUT = `const RTL_LOCALES = new Set(["ar"]);
export default function Layout({ locale }) {
  const dir = RTL_LOCALES.has(locale) ? "rtl" : "ltr";
  return <html lang={locale} dir={dir} />;
}
`;
let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-ar-category-"));
  for (const dir of ["sandbox", "eval/fixtures/app/messages", "eval/fixtures/app/src/app/[locale]"]) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  copyFileSync(SCRIPT, join(root, "sandbox", "render-ar.mjs"));
  writeFileSync(join(root, "eval/fixtures/app/src/app/[locale]/layout.tsx"), LAYOUT);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function renderLocal(message: string) {
  writeFileSync(join(root, "eval/fixtures/app/messages/ar.json"), JSON.stringify({ home: { cartSummary: message } }));
  return spawnSync(process.execPath, [join(root, "sandbox", "render-ar.mjs"), "--mode", "local"], { encoding: "utf8" });
}

it("fails when the few form is missing, although the three strings differ", () => {
  const run = renderLocal("{count, plural, one {منتج واحد} two {منتجان} other {# منتج}}");
  expect(run.status).toBe(1);
  expect(run.stderr).toContain("few");
});

it("passes when one, two and few are all there", () => {
  const run = renderLocal("{count, plural, one {منتج واحد} two {منتجان} few {# منتجات} other {# منتج}}");
  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
});
