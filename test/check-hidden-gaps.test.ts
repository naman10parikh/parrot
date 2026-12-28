/** Gaps the gate let through, and complete messages it refused. */
import { afterAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";
import { runInit } from "../src/cli/commands/init.js";

const TMP = mkdtempSync(join(tmpdir(), "parrot-gaps-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

let n = 0;
/** The checks that fail for an app with this English catalog, this second catalog and a layout with no dir. */
function failed(locale: string, en: object, other: object): string[] {
  const root = join(TMP, "app" + n++);
  for (const d of ["app", "messages"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "app", "layout.tsx"), "export const L = () => <html>x</html>;");
  writeFileSync(join(root, "messages", "en.json"), JSON.stringify(en));
  writeFileSync(join(root, "messages", locale + ".json"), JSON.stringify(other));
  return runCheck(root, []).failures.map((f) => f.check);
}

describe("check: hidden gaps", () => {
  it("reports a missing key called constructor", () => {
    expect(failed("pl", { constructor: "Constructor", driver: "Driver" }, { driver: "Kierowca" })).toEqual(["key-completeness"]);
  });

  it("reports a text that is null, as a translation file has it before anyone wrote it", () => {
    expect(failed("pl", { cart: { title: "Cart" } }, { cart: { title: null } })).toEqual(["key-completeness"]);
  });

  it.each(["ar", "ckb", "ug", "sd", "pa-Arab"])("reports the right-to-left locale %s when no layout sets dir", (locale) => {
    expect(failed(locale, { a: "a" }, { a: "a" })).toEqual(["rtl"]);
  });

  it.each(["{n, plural, one {'{{' #} other {#}}", "{n, plural, one {#} other {noun, plural, feminine}}"])("accepts the complete message %s", (message) => {
    expect(failed("de", { a: message }, { a: message })).toEqual([]);
  });
});

it("init writes a layout that turns right to left for each such locale, and only for those", () => {
  runInit(join(TMP, "init"), "next-intl", ["en", "ckb"], "en");
  const layout = readFileSync(join(TMP, "init", "src/app/[locale]/layout.tsx"), "utf8");
  const code = [/const RTL_LOCALES = .*;/, /const dir = .*;/].map((re) => re.exec(layout)?.[0]).join("\n");
  const dirOf = new Function("locale", code + "\nreturn dir;") as (locale: string) => string;
  expect(["ar", "he", "ckb", "ug", "sd", "ur-PK", "pa-Arab"].map(dirOf)).toEqual(Array(7).fill("rtl"));
  expect(["en", "pl", "pa", "ku", "zh-Hant"].map(dirOf)).toEqual(Array(5).fill("ltr"));
});
