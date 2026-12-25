import { describe, it, expect, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInit } from "../src/cli/commands/init.js";

let dir = "";
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runInit writes beside the app folder that Next.js loads", () => {
  it("uses the root when app/ is at the root (Next ignores src/app there)", () => {
    dir = mkdtempSync(join(tmpdir(), "parrot-init-root-"));
    mkdirSync(join(dir, "app"));
    const result = runInit(dir, "next-intl", ["en", "pl"], "en");
    expect(result.middlewareFile).toBe("proxy.ts");
    expect(existsSync(join(dir, "proxy.ts"))).toBe(true);
    expect(existsSync(join(dir, "app", "[locale]", "layout.tsx"))).toBe(true);
    expect(existsSync(join(dir, "src"))).toBe(false);
    expect(readFileSync(join(dir, "i18n", "request.ts"), "utf8")).toContain("import(`../messages/${locale}.json`)");
  });

  it("still uses src/ when there is no root app folder", () => {
    dir = mkdtempSync(join(tmpdir(), "parrot-init-src-"));
    const result = runInit(dir, "next-intl", ["en", "pl"], "en");
    expect(result.middlewareFile).toBe("src/proxy.ts");
    expect(readFileSync(join(dir, "src", "i18n", "request.ts"), "utf8")).toContain("import(`../../messages/${locale}.json`)");
  });
});
