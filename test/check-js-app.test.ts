import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "parrot-check-js-"));
  mkdirSync(join(dir, "messages"));
  mkdirSync(join(dir, "app", "[locale]"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { next: "^16.0.0" } }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runCheck on a JavaScript Next.js app", () => {
  it("flags page.js without setRequestLocale and middleware.js on Next 16", () => {
    writeFileSync(join(dir, "messages", "en.json"), JSON.stringify({ title: "Hi" }));
    writeFileSync(join(dir, "middleware.js"), "export default function middleware() {}\n");
    writeFileSync(join(dir, "app", "[locale]", "page.js"), "export default function Page() { return null; }\n");
    const legs = runCheck(dir, []).failures.map((f) => f.check);
    expect(legs).toContain("setRequestLocale");
    expect(legs).toContain("middleware");
  });

  it("reads dir from layout.js for a right-to-left locale", () => {
    writeFileSync(join(dir, "messages", "ar.json"), JSON.stringify({ title: "x" }));
    writeFileSync(
      join(dir, "app", "[locale]", "layout.js"),
      'export default async function L({ children, params }) { const { locale } = await params; setRequestLocale(locale); return <html dir="rtl"><body>{children}</body></html>; }\n',
    );
    expect(runCheck(dir, []).failures).toEqual([]);
  });
});
