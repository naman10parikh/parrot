// Hardcoded copy is a catalog bypass in every script, not only in Latin letters.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findHardcodedStrings } from "../src/lib/hardcoded-heuristic.js";

const HOOK = join(dirname(fileURLToPath(import.meta.url)), "..", ".claude", "hooks", "i18n-string-gate.js");

describe("hardcoded strings in non-Latin scripts", () => {
  it("flags Russian and Arabic JSX text", () => {
    expect(findHardcodedStrings("x.tsx", "<button>Добавить в корзину</button>")[0]?.text).toBe("Добавить в корзину");
    expect(findHardcodedStrings("x.tsx", "<button>أضف إلى السلة</button>").length).toBe(1);
  });

  it("still ignores text with no letters", () => {
    expect(findHardcodedStrings("x.tsx", "<span>12 / 34 %</span>").length).toBe(0);
  });

  it("the string gate hook blocks the same text", () => {
    const input = JSON.stringify({
      tool_name: "Write",
      tool_input: { file_path: "/x/Cart.tsx", content: "<button>Добавить в корзину</button>" },
    });
    expect(spawnSync(process.execPath, [HOOK], { input, encoding: "utf8" }).status).toBe(2);
  });
});
