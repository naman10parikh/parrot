// A route folder may be called `coverage` or `build`. Only the build output beside package.json is skipped.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runCheck } from "../src/cli/commands/check.js";
import { walkFiles } from "../src/cli/util/fs-walk.js";

describe("walkFiles and route folders named like build output", () => {
  let app: string;
  const write = (rel: string, content: string): void => {
    const full = join(app, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  };

  beforeEach(() => {
    app = mkdtempSync(join(tmpdir(), "parrot-walk-"));
    write("package.json", JSON.stringify({ name: "app" }));
    write("messages/en.json", JSON.stringify({ home: { title: "Welcome" } }));
  });
  afterEach(() => {
    rmSync(app, { recursive: true, force: true });
  });

  it("check fails on a [locale]/coverage page with no setRequestLocale", () => {
    write("src/app/[locale]/coverage/page.tsx", "export default function Page() { return null; }\n");
    const result = runCheck(app, ["en"]);
    expect(result.failures.map((f) => f.check)).toContain("setRequestLocale");
    expect(result.pass).toBe(false);
  });

  it("still skips the build output beside package.json", () => {
    write("dist/page.tsx", "");
    write("coverage/page.tsx", "");
    write("node_modules/x/page.tsx", "");
    expect(walkFiles(app, [".tsx"])).toEqual([]);
  });
});
