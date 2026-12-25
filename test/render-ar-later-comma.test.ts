/** sandbox/render-ar.mjs must read the plural forms of a message that has a comma later in its text. */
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
const MESSAGE =
  "لديك {count, plural, zero {لا منتجات} one {منتج واحد} two {منتجان} few {# منتجات} many {# منتجًا} other {# منتج}}, شكرًا";
let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "parrot-ar-comma-"));
  for (const dir of ["sandbox", "eval/fixtures/app/messages", "eval/fixtures/app/src/app/[locale]"]) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  copyFileSync(SCRIPT, join(root, "sandbox", "render-ar.mjs"));
  writeFileSync(join(root, "eval/fixtures/app/src/app/[locale]/layout.tsx"), LAYOUT);
  writeFileSync(join(root, "eval/fixtures/app/messages/ar.json"), JSON.stringify({ home: { cartSummary: MESSAGE } }));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("passes for a valid plural message with a comma after the plural block", () => {
  const run = spawnSync(process.execPath, [join(root, "sandbox", "render-ar.mjs"), "--mode", "local"], { encoding: "utf8" });
  expect(run.stderr).toBe("");
  expect(run.status).toBe(0);
});
