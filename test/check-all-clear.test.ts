/** `check` gives the all-clear only when every text of every folder is there and can be shown, and the layout really turns. */
import { afterAll, expect, it } from "vitest";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";
import { icuSyntaxFault } from "../src/lib/icu-parse.js";

const TMP = mkdtempSync(join(tmpdir(), "parrot-clear-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

let apps = 0;
/** The failures of an app with these files, each as "check locale". */
function failures(files: Record<string, unknown>, locales: string[] = []): string[] {
  const root = join(TMP, "app" + apps++);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof body === "string" ? body : JSON.stringify(body));
  }
  const { failures, pass } = runCheck(root, locales);
  expect(pass).toBe(failures.length === 0);
  return [...new Set(failures.map((f) => [f.check, f.locale].filter(Boolean).join(" ")))].sort();
}

const LTR = "export const L = () => <html>x</html>;";

it("sees a missing text in every folder of catalogs, not only in the last one", () => {
  const files = { "app/layout.tsx": LTR, "messages/cart/en.json": { a: "A", b: "B" }, "messages/cart/pl.json": { a: "A" }, "messages/home/en.json": { t: "T" }, "messages/home/pl.json": { t: "T" } };
  expect(failures(files)).toEqual(["key-completeness pl"]);
  expect(failures({ ...files, "messages/cart/pl.json": { a: "A", b: "B" } })).toEqual([]);
});

it("refuses a text whose brace is never closed, and accepts quoted ones", () => {
  const files = (pl: string) => ({ "app/layout.tsx": LTR, "messages/en.json": { a: "Hello {name}" }, "messages/pl.json": { a: pl } });
  expect(failures(files("Cześć {name"))).toEqual(["format pl"]);
  expect(failures(files("Cześć {name} '{'"))).toEqual([]);
});

it("refuses every text that next-intl cannot read, and none that it can", () => {
  for (const bad of ["{}", "{ }", "{first name}", "{0.a}", "{n, plural, one {# item}}", "{g, select, a {x}}", "{g, select}", "{n, money}", "{n, plural, one # other {#}}", "a {b, }"]) {
    expect(icuSyntaxFault(bad), bad).toBeTypeOf("string");
  }
  for (const good of ["{name}", "{ name }", "{0}", "{n, number, ::currency/EUR}", "{d, date, short}", "it's {name}'s", "'{}'", "a } b", "{n, plural, offset:1 =0 {none} one {# item} other {# items}}", "{g, select, a {{x}} other {'{'}}", "{имя}"]) {
    expect(icuSyntaxFault(good), good).toBeUndefined();
  }
  const app = (pkg: string) => ({ "app/layout.tsx": LTR, "package.json": pkg, "messages/en.json": { a: "Hi {{name}}" } });
  expect(failures(app('{"dependencies":{"next-intl":"4"}}'))).toEqual(["format en"]);
  expect(failures(app('{"dependencies":{"react-i18next":"15"}}'))).toEqual([]); // {{name}} is its own grammar
});

it("reads a linked catalog, and never passes over a folder that it could not open", () => {
  const files = { "app/layout.tsx": LTR, "messages/en.json": { a: "A" }, "shared/pl.json": { b: "B" } };
  const app = (change: (root: string) => void): string[] => {
    const root = join(TMP, "app" + apps++);
    for (const [path, body] of Object.entries(files)) mkdirSync(dirname(join(root, path)), { recursive: true }), writeFileSync(join(root, path), typeof body === "string" ? body : JSON.stringify(body));
    change(root);
    return runCheck(root, []).failures.map((f) => `${f.check}: ${f.detail}`);
  };
  expect(app(() => undefined)).toEqual([]);
  expect(app((root) => symlinkSync("../shared/pl.json", join(root, "messages/pl.json"))).join()).toMatch(/missing in 'pl'/);
  expect(app((root) => symlinkSync("../shared", join(root, "messages/more"))).join()).toMatch(/messages\/more is a link/);
  if (process.getuid?.() === 0) return; // root opens every folder
  let locked = "";
  expect(app((root) => (mkdirSync((locked = join(root, "messages/cart"))), chmodSync(locked, 0))).join()).toMatch(/messages\/cart is a link or cannot be opened/);
  chmodSync(locked, 0o755);
});

it.each([
  ['<html dir="ltr">', "", ["rtl"]],
  ["<html>", '// TODO: dir="rtl" for Arabic', ["rtl"]],
  ["<html>{/* dir={dir} */}", "", ["rtl"]],
  ["<html dir={dir}>", 'const RTL_LOCALES = new Set(["ar", "he"]);', ["rtl"]],
  ["<html dir={dir}>", 'const RTL_LOCALES = new Set(["ar", "ckb"]);', []],
  ['<html dir="rtl">', "", []],
])("for Kurdish, a layout with %s and %s gives %j", (html, line, want) => {
  const layout = line + "\nexport const L = () => " + html + "x</html>;";
  expect(failures({ "app/layout.tsx": layout, "messages/en.json": { a: "a" }, "messages/ckb.json": { a: "a" } })).toEqual(want);
});

it("passes if and only if no text is missing or broken in any folder and the layout turns, over generated apps", () => {
  let seed = 20261229; // seeded, so a failure repeats
  const int = (n: number): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    const t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)] as T;
  const good = () => Array.from({ length: 1 + int(3) }, () => pick(["plik ", "عناصر ", "{name} ", "it''s ", "'{' ", "'}' ", "{p, number} ", "{g, select, a {x} other {{name}}} ", "👩 "])).join("");
  const open = () => pick([good() + "{name", "{g, select, a {x} other {y}", good() + "{", "{ " + good()]);
  const TURNS: [string, (l: string) => boolean][] = [
    [LTR, () => false],
    ['export const L = () => <html dir="ltr">x</html>;', () => false],
    ['/* <html dir="rtl"> */\n' + LTR, () => false],
    ["export const L = () => <html dir={getLangDir(l)}>x</html>;", () => true],
    ["export const L = () => <html dir='rtl'>x</html>;", () => true],
    ['const RTL_LOCALES = new Set(["ar", "he"]);\nexport const L = () => <html dir={d}>x</html>;', (l) => /^(ar|he)/.test(l)],
  ];
  let clear = 0;
  let texts = 0;
  for (let app = 0; app < 150; app++) {
    const [locale, rtl] = pick([["pl", false], ["ar", true], ["ar-EG", true], ["ckb", true], ["ug", true]] as const);
    const [layout, turns] = pick(TURNS);
    const files: Record<string, unknown> = { "app/layout.tsx": layout };
    const want = new Set<string>(rtl && !turns(locale) ? ["rtl"] : []);
    const rate = pick([0, 0, 12]); // two apps in three have no broken text
    for (const folder of pick([[""], ["cart/", "home/"], ["", "a/b/", "zoo/"]])) {
      const [en, other]: Record<string, string>[] = [{}, {}];
      for (let i = 0; i < 6; i++, texts++) {
        en![pick(["title", "a.b", "ключ"]) + i] = good();
      }
      for (const key of Object.keys(en!)) {
        const fault = int(100) < rate ? pick(["missing", "open", "open en"]) : "";
        if (fault === "missing") want.add("key-completeness " + locale);
        else other![key] = fault === "open" ? open() : good();
        if (fault === "open") want.add("format " + locale);
        if (fault === "open en") en![key] = open();
        if (fault === "open en") want.add("format en");
      }
      files["messages/" + folder + "en.json"] = en;
      files["messages/" + folder + locale + ".json"] = other;
    }
    expect(failures(files, pick([[], ["en", locale]])), JSON.stringify(files)).toEqual([...want].sort());
    if (want.size === 0) clear++;
  }
  expect(texts).toBeGreaterThan(1000);
  expect(clear).toBeGreaterThan(20);
});
