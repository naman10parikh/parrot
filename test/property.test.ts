// Rules that must hold for any input, tried on generated inputs (seeded, so every run is the same). A break prints the input.
import { afterAll, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { runCheck } from "../src/cli/commands/check.js";
import { handleLine, serveStdio, type JsonRpcResponse } from "../src/mcp/jsonrpc.js";

let seed = 20261227;
function int(n: number): number {
  seed = (seed + 0x6d2b79f5) | 0;
  const t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  return ((t ^ (t >>> 14)) >>> 0) % n;
}
const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)] as T;
const list = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
const some = (xs: readonly string[], max: number) => list(int(max + 1), () => pick(xs)).join("");
const TMP = mkdtempSync(join(tmpdir(), "parrot-property-"));
afterAll(() => rmSync(TMP, { recursive: true, force: true }));

it(".mcp.json guard: a typed-in key is blocked in any form, a plain reference never is", () => {
  // The hook runs as soon as it is loaded, so its function is taken from the source.
  const source = readFileSync(new URL("../.claude/hooks/i18n-string-gate.js", import.meta.url), "utf8").replace(/^#!.*/, "");
  const find = new Function(source.replace(/main\(\);\s*$/, "return firstLiteralSecretInMcp;"))() as (content: string) => unknown;
  const ref = () => "\${" + pick(["VAR", "A_1", "user_config.k"]) + pick(["", ":-"]) + "}";
  for (let i = 0; i < 1500; i++) {
    const servers = list(1 + int(3), (s) => ({
      name: some(["a", "é", "サ", "👩", " ", "."], 3) + s,
      env: Object.fromEntries(list(1 + int(3), (k) => [pick(["API_", "x", "ключ"]) + pick(["TOKEN", "key", "Secret"]) + k, ref() as unknown])),
    }));
    const target = pick(servers);
    const key = pick(Object.keys(target.env));
    const typed = "sk-" + some(["Z9", "q", "-", "_", "{", "}", "$", "é", "0".repeat(2000)], 40) + "7";
    const planted = int(2) === 0;
    if (planted) target.env[key] = pick([typed, "\${VAR:-" + typed + "}", ref() + typed + ref(), typed + ref(), ref() + typed, [typed], 90071992547409, null]);
    const content = JSON.stringify({ mcpServers: Object.fromEntries(servers.map((s) => [s.name, { command: "npx", env: s.env }])) });
    expect(find(content), "input: " + content).toEqual(planted ? { server: target.name, key } : null);
  }
});

it("MCP line reader: each request gets one answer under its own id, an unknown method gets an error, no line stops it", async () => {
  const bits = ["", "item", "plików", "عناصر", "项目", "👩‍👩‍👧", "\u{2028}", "\u{2029}", "\u{85}", "\0", "\n", "\r", '"', "\\", "{", "'", "\u{feff}", "\u{d800}", "x".repeat(5000)];
  const handlers = { echo: (p: Record<string, unknown>) => p };
  const sent = list(1500, (i): { line: string; id?: unknown; want?: unknown } => {
    const id = pick([i, "id " + i + some(bits, 1)]);
    const params = { text: some(bits, 5), n: pick([0, -1, 1e308, 0.1, 5e-324, null, true]) };
    return pick([
      { line: JSON.stringify({ jsonrpc: "2.0", id, method: "echo", params }), id, want: params },
      { line: JSON.stringify({ jsonrpc: "2.0", id, method: pick(["nope", "", "constructor", "toString", "__proto__", "valueOf", "Echo"]), params }), id, want: -32601 },
      { line: JSON.stringify({ jsonrpc: "2.0", method: pick(["echo", "notifications/cancelled", "toString"]), params }) },
      { line: pick(["null", " null\t", "5", "-0.5", "true", '"x"', "[]", "[null]", "{}", '{"id":null}']), id: null, want: -32600 },
      { line: JSON.stringify({ jsonrpc: "2.0", id, params }).slice(0, -1 - int(9)), id: null, want: -32700 },
      { line: pick(["", " ", "\t"]) },
    ]);
  });
  const [all, read]: [string[], string[]] = [[], []];
  const show = (r: JsonRpcResponse) => JSON.stringify([r.id, r.error ? r.error.code : r.result]);
  for (const { line, id, want } of sent) {
    const got: string[] = [];
    await handleLine(line, handlers, (r) => got.push(show(r))).catch((e) => got.push("stopped: " + e));
    expect(got, "input: " + line).toEqual(id === undefined ? [] : [JSON.stringify([id, want])]);
    all.push(...got);
  }
  // The same lines through the stream, cut at any byte, get the same answers.
  const [input, output] = [new PassThrough(), new PassThrough()];
  output.on("data", (d) => read.push(show(JSON.parse(String(d)) as JsonRpcResponse)));
  serveStdio(handlers, input, output);
  const bytes = Buffer.from(sent.map((s) => s.line).join("\n"));
  for (let at = 0; at < bytes.length; ) input.write(bytes.subarray(at, (at += 1 + int(9000))));
  input.end();
  for (let t = 0; t < 40 && read.length < all.length; t++) await new Promise((done) => setTimeout(done, 25));
  const lost = all.filter((a) => !read.includes(a));
  expect([read.length, ...lost], "requests that got no answer from the stream").toEqual([all.length]);
});

it("check: fails for each missing text, plural form or text direction, and for nothing else", () => {
  const locales = [...list(676, (i) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))), "ckb", "syr", "pa-Arab", "zh-Hant", "es-419", "ar-EG"]
    .filter((l) => l !== "en" && Intl.PluralRules.supportedLocalesOf(l).length > 0);
  const isRtl = (l: string) => {
    const tag = new Intl.Locale(l) as Intl.Locale & Partial<{ getTextInfo(): { direction: string }; textInfo: { direction: string } }>;
    return (tag.getTextInfo?.() ?? tag.textInfo)?.direction === "rtl";
  };
  const words = () => some(["# ", "plików ", "عناصر ", "it''s ", "l'eau ", "'{' ", "'}' ", "'{{' ", "'{name}' ", "{name} ", "{p, number, percent} ", "<b>x</b> ", "noun, plural, feminine ", "\n", "👩‍👩‍👧 "], 3);
  const gap = () => pick(["", " ", "\n  "]);
  const plural = (locale: string, short: boolean) => {
    const kind = pick(["plural", "selectordinal"] as const);
    const rules = new Intl.PluralRules(locale, { type: kind === "plural" ? "cardinal" : "ordinal" });
    const forms = [...new Set(["other", ...[...list(120, (n) => n), 1000, 1e6].map((n) => rules.select(n))])].sort(() => int(3) - 1);
    const branches = forms.slice(short ? 1 : 0).map((form) => form + gap() + "{" + words() + "}" + gap()).join("");
    const arg = "{" + gap() + "n" + gap() + "," + gap() + kind + gap() + "," + gap() + pick(["", "offset:1 ", "=0{" + words() + "} "]) + branches + "}";
    return pick([arg, words() + arg + words(), "{g, select, a {" + arg + "} other {" + words() + "}}"]);
  };
  for (let app = 0; app < 60; app++) {
    const [locale, dir, faults] = [pick(locales), pick(["", " dir={d}"]), pick([["none"], ["none", "none", "absent", "null", "plural"]])];
    const [en, other] = [Object.create(null), Object.create(null)] as [Record<string, unknown>, Record<string, unknown>];
    const want = isRtl(locale) && !dir ? ["rtl"] : [];
    let missing = 0;
    for (let i = 0; i < 25; i++) {
      const key = pick(["constructor", "toString", "__proto__", "title", "ключ", "a-b", "7", "👩"]) + (int(3) ? i : "");
      if (key in en) continue;
      en[key] = pick([words, () => plural("en", false)])();
      const fault = pick(faults);
      if (fault === "absent" || fault === "null") missing++;
      if (fault === "plural") want.push(locale + " " + key);
      if (fault !== "absent") other[key] = fault === "null" ? null : plural(locale, fault === "plural");
    }
    if (missing) want.push("missing " + missing);
    const root = join(TMP, String(app));
    for (const d of ["app", "messages"]) mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, "app/layout.tsx"), "export const L = () => <html" + dir + ">x</html>;");
    for (const [l, texts] of [["en", en], [locale, other]] as const) writeFileSync(join(root, "messages", l + ".json"), JSON.stringify(texts));
    const { failures, pass } = runCheck(root, []);
    // A plural that lost its 'other' is also a text that next-intl cannot read, and check says both.
    const got = failures.filter((f) => !/(?:plural|selectordinal)} has no 'other' branch/.test(f.detail)).map((f) => (f.check === "plural" ? f.locale + " " + /^key '(.*?)':/s.exec(f.detail)?.[1] : f.check === "key-completeness" ? "missing " + parseInt(f.detail, 10) : f.check));
    const odd = Object.keys(en).filter((k) => [locale, "en"].some((l) => want.includes(l + " " + k) !== got.includes(l + " " + k)));
    const input = JSON.stringify([locale, dir, Object.keys(en).filter((k) => other[k] == null), odd.map((k) => [k, en[k], other[k]])]);
    expect([pass, ...got.sort()], "input: " + input).toEqual([want.length === 0, ...want.sort()]);
  }
});
