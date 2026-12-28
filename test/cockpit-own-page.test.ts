/** The cockpit answers its own page, curl and scripts, never another website. Text in its data is shown, never run. */

import { afterAll, beforeAll, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// The real server in a temp folder, with a stand-in CLI: no build, no run log.
const TMP = mkdtempSync(join(tmpdir(), "parrot-own-page-"));
const AR = join(TMP, "eval", "fixtures", "app", "messages", "ar.json");
let srv: ChildProcess;
let port = 0;

beforeAll(async () => {
  for (const dir of ["cockpit", "scripts", "bin", dirname(AR).slice(TMP.length)]) mkdirSync(join(TMP, dir), { recursive: true });
  for (const file of ["cockpit/server.mjs", "scripts/brain-search.mjs"]) copyFileSync(join(ROOT, file), join(TMP, file));
  writeFileSync(join(TMP, "bin", "parrot"), 'console.log("the check ran");\n');
  port = await new Promise<number>((done) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port: free } = probe.address() as AddressInfo;
      probe.close(() => done(free));
    });
  });
  srv = spawn(process.execPath, [join(TMP, "cockpit", "server.mjs"), "--port", String(port)]);
  await new Promise<void>((ready, failed) => {
    srv.stdout?.once("data", () => ready());
    srv.once("exit", (code) => failed(new Error("cockpit exited " + code)));
  });
});
afterAll(() => {
  srv?.kill();
  rmSync(TMP, { recursive: true, force: true });
});

type Headers = Record<string, string>;
/** One request with these headers. It uses node:http because fetch sets the Host header itself. */
function ask(method: string, path: string, headers: Headers = {}, body = ""): Promise<{ status?: number; text: string }> {
  return new Promise((done, failed) => {
    const options = { host: "127.0.0.1", port, method, path, headers: { host: "localhost:" + port, ...headers } };
    const req = request(options, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (d: string) => (text += d)).on("end", () => done({ status: res.statusCode, text }));
    });
    req.on("error", failed).end(body);
  });
}

const DATA = "/api/brain/files";
const CROSS = { "sec-fetch-site": "cross-site" };
const CHECK = JSON.stringify({ action: "check", dir: "eval/fixtures/app" });

it("answers its own page, curl and scripts, and opens from a link on another site", async () => {
  const own = { origin: "http://localhost:" + port, "sec-fetch-site": "same-origin" };
  expect((await ask("GET", DATA)).status).toBe(200);
  expect((await ask("GET", DATA, own)).status).toBe(200);
  expect((await ask("GET", DATA, { host: "127.0.0.1:" + port, "sec-fetch-site": "none" })).status).toBe(200);
  expect((await ask("GET", "/ar-proof", CROSS)).status).toBe(200);
  expect(await ask("GET", "/api/brain/file?name=constructor")).toMatchObject({ status: 404, text: expect.stringContaining("unknown brain file") });
  expect((await ask("POST", "/api/action", {}, CHECK)).text).toContain("the check ran");
  expect((await ask("POST", "/api/action", own, CHECK)).text).toContain("the check ran");
});

it("refuses every other website, and runs nothing for it", async () => {
  // A name of its own that points at this machine, then calls from its own page.
  const names = ["evil.example", "localhost.evil.example", "127.0.0.1.evil.example", "evil-localhost", "127-0-0-1", "localhost:1.evil.example"];
  const foreign: [string, string, Headers][] = [
    ...names.flatMap((host): [string, string, Headers][] => [["GET", "/ar-proof", { host }], ["GET", DATA, { host }]]),
    ["GET", DATA, CROSS],
    ["GET", "/x/.." + DATA, CROSS],
    ["GET", "//x" + DATA, CROSS],
    ["GET", DATA, { origin: "null" }],
    ["GET", DATA, { origin: "http://localhost:1" }], // another server on this machine
    ["GET", DATA, { "sec-fetch-site": "same-site" }],
    ["POST", "/api/action", { origin: "https://evil.example", "content-type": "text/plain" }],
    ["POST", "/api/action", { ...CROSS, "content-type": "text/plain" }],
    ["POST", "/", { origin: "https://evil.example" }],
  ];
  for (const [method, path, headers] of foreign) {
    const { status, text } = await ask(method, path, headers, method === "POST" ? CHECK : "");
    expect([status, text.includes("the check ran")], method + " " + path + " " + JSON.stringify(headers)).toEqual([403, false]);
  }
});

let seed = 20261228;
/** A whole number from 0 up to n, without n (mulberry32). */
function int(n: number): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % n;
}
// No { } or #: in a translation they are syntax.
const PIECES = ["<img src=x onerror=a>", "</li>", "<", ">", '"', "'", "&", "&lt;", "&quot;", "\\", "');a()//", "</script>"]
  .concat(["\n", "\u{2028}", "عناصر", "日本", "😀", " ", ".", "T", "$&"]);
const generated = () => "a" + Array.from({ length: int(9) }, () => PIECES[int(PIECES.length)]).join("");
const marks = (html: string) => html.replace(/[^<>"']/g, "");
const NAMES: Headers = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const read = (html: string) =>
  html.replace(/&(?:amp|lt|gt|quot|#(\d+));/g, (name, code?: string) => NAMES[name] ?? String.fromCharCode(Number(code)));

it("/ar-proof shows a translation as text, for 1,020 generated texts, and a broken file too", async () => {
  const proof = async (one: string, two: string, few: string) => {
    const cartSummary = "{count, plural, one {" + one + "} two {" + two + "} few {" + few + "} other {x}}";
    writeFileSync(AR, JSON.stringify({ home: { cartSummary } }));
    return (await ask("GET", "/ar-proof")).text;
  };
  const plain = marks(await proof("a", "b", "c"));
  for (let n = 0; n < 340; n++) {
    const texts = [generated(), generated(), generated()] as const;
    const html = await proof(...texts);
    const shown = [...html.matchAll(/class="ar-plural">([^<]*)<\/li>/g)].map((m) => read(m[1] ?? ""));
    expect([marks(html), ...shown], "input: " + JSON.stringify(texts)).toEqual([plain, ...texts.map((t) => t.trim())]);
  }
  writeFileSync(AR, "<svg onload=a()>");
  const broken = (await ask("GET", "/ar-proof")).text;
  expect(broken).toContain("ar.json parse error");
  expect(broken).not.toContain("<svg");
}, 20_000);

it("the page shows text as text wherever it writes it, for 1,000 generated texts", async () => {
  let [text, written]: [string, string[]] = ["", []];
  let reply: object = {};
  const element = (sel: string) => ({
    value: sel === "#ask-verb" ? "check" : text,
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    set innerHTML(html: string) { written.push(sel + html); },
  });
  const page = vm.createContext({
    document: { querySelector: element, querySelectorAll: () => [] },
    fetch: async () => ({ ok: !("error" in reply) || "level" in reply, status: 200, json: async () => reply }),
  }) as { esc: (s: string) => string } & Record<string, (name?: string) => Promise<void>>;
  vm.runInContext(readFileSync(join(ROOT, "cockpit", "public", "app.js"), "utf8"), page);
  // Every field of a reply is the same text t: a reply with rows, one with none, a failed eval, and an error.
  const replies = (t: string): object[] => [
    {
      files: [], markdown: t, hits: [{ file: t, heading: t, score: t, snippet: t }], aggregate: { total: t, commands: [] },
      recent: [{ ts: t, cmd: t, jtbd: t, model: t, duration_ms: t, outcome: t, findings_count: t }], blocking: [t],
      level: t, green: false, f1: t, blockingFail: [t], l1: [{ name: t }], l2: [{ id: t, f1: t, ok: false }], l3: { note: t },
      exit: t, output: t, dir: t,
    },
    { files: [], hits: [], recent: [] },
    { level: 2, green: null, error: t },
    { error: t },
  ];
  const shown = async (t: string) => {
    [text, written] = [t, []];
    for (reply of replies(t)) {
      for (const view of ["loadBrain", "openBrainFile", "runBrainSearch", "loadRuns", "loadEvals", "ask"]) await page[view]?.(t);
    }
    return written.map(marks);
  };
  await shown("a"); // the page's own start is over after this
  const plain = await shown("a");
  for (let n = 0; n < 1000; n++) {
    const t = generated();
    expect([await shown(t), read(page.esc(t))], "input: " + JSON.stringify(t)).toEqual([plain, t]);
  }
}, 20_000);
