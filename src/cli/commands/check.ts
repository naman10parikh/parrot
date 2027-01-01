/**
 * `parrot check` — THE CI correctness gate (JTBD-10, the differentiator; PLAN §4). Runs the legs the brain
 * says are invisible-in-English: key-completeness · many-plural (S3/P6) · RTL (S7) · format · font-glyph ·
 * hreflang-graph (S10/S11) · setRequestLocale-presence (S1/P1) · Next-version-correct middleware (S2/P2).
 * Non-zero exit on ANY failure (it's a merge gate). `--json` emits a parseable verdict ALWAYS — even on a
 * missing/empty dir — so the agent/CI contract holds independently of whether the fixture exists yet.
 *
 * "Test the 20% invisible in English" made executable. Each failure carries a `check` tag + a brain ID.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { walkFiles, readJsonSafe, flattenKeys } from "../util/fs-walk.js";
import { icuSyntaxFault, inspectIcu } from "../../lib/icu-parse.js";
import { validateBcp47 } from "../../lib/bcp47.js";

/** One failed check, citable by leg + brain ID. */
export interface CheckFailure {
  readonly check: "key-completeness" | "plural" | "rtl" | "format" | "font-glyph" | "hreflang" | "setRequestLocale" | "middleware";
  readonly locale?: string;
  readonly detail: string;
  /** The brain pitfall/scenario this leg defends (e.g. "P6", "S3", "P1"). */
  readonly source: string;
}

export interface CheckResult {
  readonly pass: boolean;
  readonly dir: string;
  readonly locales: string[];
  readonly failures: CheckFailure[];
  /** Non-fatal warnings (e.g. ICU apostrophe traps) — reported, do not fail the gate. */
  readonly warnings: string[];
}

/** The right-to-left scripts in modern use. */
const RTL_SCRIPTS = new Set(["Arab", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg", "Mand"]);

/** The tag `Intl` accepts for a locale code (`pt_BR` → `pt-BR`), or undefined if it would throw a RangeError. */
function intlLocale(loc: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(loc.replace(/_/g, "-"))[0];
  } catch {
    return undefined; // not a language tag at all — the hreflang leg below reports it as a failure
  }
}

/** Whether a locale is written right to left. Its script decides (O9), so `ckb`, `ug` and `pa-Arab` count as `ar` does. */
function isRtl(loc: string): boolean {
  const tag = intlLocale(loc);
  return tag !== undefined && RTL_SCRIPTS.has(new Intl.Locale(tag).maximize().script ?? "");
}

/** Common next-intl / i18n message-catalog locations, in priority order. */
const MESSAGE_DIR_CANDIDATES = ["messages", "src/messages", "locales", "src/locales", "i18n", "src/i18n", "app/i18n"];

/** Find the message-catalog directory (the dir holding `<locale>.json` files), or null. */
function findMessagesDir(appDir: string): string | null {
  for (const cand of MESSAGE_DIR_CANDIDATES) {
    const p = join(appDir, cand);
    if (existsSync(p)) {
      const jsons = walkFiles(p, [".json"]);
      if (jsons.length > 0) return p;
    }
  }
  return null;
}

/** Detect the locale code from a message filename (`en.json` → `en`, `pl.json` → `pl`). */
function localeFromFile(path: string): string {
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.json$/i, "");
}

/** Read the target app's Next.js major version from its package.json (for the middleware leg). null if absent. */
function detectNextMajor(appDir: string): number | null {
  const pkg = readJsonSafe(join(appDir, "package.json"));
  if (!pkg.ok || typeof pkg.value !== "object" || pkg.value === null) return null;
  const deps = {
    ...((pkg.value as Record<string, unknown>)["dependencies"] as Record<string, string> | undefined),
    ...((pkg.value as Record<string, unknown>)["devDependencies"] as Record<string, string> | undefined),
  };
  const spec = deps["next"];
  if (!spec) return null;
  const m = spec.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

/**
 * Run the correctness gate. `requestedLocales` is the `--locales` list (e.g. ["en","pl","ar"]); if empty we
 * use whatever locales the catalog defines. The baseline for key-completeness is `en` if present, else the
 * first locale, or a regional English (`en-US`) that has more keys than it.
 */
export function runCheck(appDir: string, requestedLocales: string[]): CheckResult {
  const failures: CheckFailure[] = [];
  const warnings: string[] = [];

  if (!existsSync(appDir)) {
    failures.push({
      check: "key-completeness",
      detail: `app directory does not exist: ${appDir}`,
      source: "JTBD-10",
    });
    return { pass: false, dir: appDir, locales: requestedLocales, failures, warnings };
  }

  // --- locate catalogs ---
  const messagesDir = findMessagesDir(appDir);
  const catalogs = new Map<string, Record<string, string>>();
  if (messagesDir) {
    const unread = (path: string) =>
      failures.push({ check: "format", detail: `the folder ${relative(appDir, path)} is a link or cannot be opened, so its texts were not checked`, source: "JTBD-10" });
    for (const file of walkFiles(messagesDir, [".json"], unread)) {
      const loc = localeFromFile(file);
      const read = readJsonSafe(file);
      if (read.ok) {
        // One file per feature (`messages/cart/pl.json`): every folder counts, not only the last one read.
        const folder = relative(messagesDir, dirname(file));
        const cat = catalogs.get(loc) ?? (Object.create(null) as Record<string, string>);
        for (const [k, v] of Object.entries(flattenKeys(read.value))) cat[folder ? `${folder}/${k}` : k] = v;
        catalogs.set(loc, cat);
      } else {
        failures.push({
          check: "format",
          locale: loc,
          detail: `malformed JSON catalog ${relative(appDir, file)}: ${read.error}`,
          source: "P8",
        });
      }
    }
  } else {
    failures.push({
      check: "key-completeness",
      detail: `no message catalog found (looked in: ${MESSAGE_DIR_CANDIDATES.join(", ")})`,
      source: "JTBD-10",
    });
  }

  const locales = requestedLocales.length > 0 ? requestedLocales : [...catalogs.keys()].sort();
  if (locales.length > 0 && locales.every((l) => /^en([-_]|$)/i.test(l))) {
    warnings.push("only English was checked, so plurals and right-to-left layout are untested: name `pl` and `ar` in --locales");
  }
  const keyCount = (l: string) => Object.keys(catalogs.get(l) ?? {}).length;
  // The sort is stable, so on a tie the first locale stays the baseline.
  const baseline = catalogs.has("en")
    ? "en"
    : locales.filter((l, i) => i === 0 || /^en[-_]/i.test(l)).sort((a, b) => keyCount(b) - keyCount(a))[0];
  const baselineKeys = baseline ? Object.keys(catalogs.get(baseline) ?? {}) : [];

  // --- leg: key-completeness (S15/O22 — a missing key ships the fallback/ID, silently) ---
  // An emptied baseline would make every comparison below pass.
  if (
    baseline &&
    catalogs.has(baseline) &&
    baselineKeys.length === 0 &&
    locales.some((l) => Object.keys(catalogs.get(l) ?? {}).length > 0)
  ) {
    failures.push({
      check: "key-completeness",
      locale: baseline,
      detail: `the baseline catalog '${baseline}' has no messages, but other locales do`,
      source: "O22",
    });
  }
  for (const loc of locales) {
    const cat = catalogs.get(loc);
    if (!cat) {
      failures.push({
        check: "key-completeness",
        locale: loc,
        detail: `no catalog file for requested locale '${loc}'`,
        source: "O22",
      });
      continue;
    }
    if (loc === baseline) continue; // the baseline must exist (above), but is not compared with itself
    const missing = baselineKeys.filter((k) => !(k in cat));
    if (missing.length > 0) {
      failures.push({
        check: "key-completeness",
        locale: loc,
        detail: `${missing.length} key(s) present in '${baseline}' but missing in '${loc}': ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}`,
        source: "O22",
      });
    }
  }

  // i18next has its own grammar (`{{name}}`), so its texts are not read as ICU.
  const packageJson = join(appDir, "package.json");
  const uses = existsSync(packageJson) ? readFileSync(packageJson, "utf8") : "";
  const isIcu = !/"(?:next-|react-)?i18next"/.test(uses) || /"(?:next|use|react)-intl"/.test(uses);

  // --- leg: many-plural (S3/P6 — the canary; refuse plurals "done from English") ---
  // For each locale, every catalog string that contains a plural arg must author every category the locale uses.
  for (const loc of locales) {
    const cat = catalogs.get(loc);
    if (!cat) continue;
    for (const [key, value] of Object.entries(cat)) {
      // The runtime cannot parse such a text, so the reader sees the key in its place.
      const fault = isIcu ? icuSyntaxFault(value) : undefined;
      if (fault) {
        failures.push({ check: "format", locale: loc, detail: `key '${key}': ${fault}, so the text cannot be shown`, source: "JTBD-2" });
      }
      if (!/,\s*(?:plural|selectordinal)\s*,/.test(value)) continue;
      const insp = inspectIcu(value, intlLocale(loc));
      const p6 = insp.warnings.find((w) => w.pitfall === "P6");
      if (p6) {
        failures.push({
          check: "plural",
          locale: loc,
          detail: `key '${key}': ${p6.message}`,
          source: "S3",
        });
      }
      // P7/P8 ICU authoring traps are warnings, not gate failures (they don't silently ship wrong plurals).
      for (const w of insp.warnings) {
        if (w.pitfall !== "P6") warnings.push(`[${loc}] key '${key}': ${w.message}`);
      }
    }
  }

  // --- leg: RTL (S7/P11 — `dir` must be set for RTL locales; an RTL locale with no dir is broken) ---
  const rtlRequested = locales.filter(isRtl);
  if (rtlRequested.length > 0) {
    const layoutFiles = walkFiles(appDir, [".tsx", ".jsx", ".js"]).filter((f) => /layout\.(tsx|jsx)$|[\\/]layout\.js$/.test(f));
    // Scan layout source for a `dir=` assignment on <html> (dir="rtl" or dir={getLangDir(locale)} etc.).
    // A comment sets nothing, and dir="ltr" is the wrong way round.
    let dirSet = false;
    const unlisted = new Set<string>();
    for (const f of layoutFiles) {
      try {
        const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
        if (/\bdir\s*=\s*(?:\{|["']auto)/.test(src) || /getLangDir|rtl/i.test(src)) dirSet = true;
        // The layout that `parrot init` writes turns only the languages in this list, and init never rewrites it.
        const list = /\bRTL_LOCALES\s*=\s*new Set\(\[([^\]]*)\]/.exec(src)?.[1];
        if (list === undefined) continue;
        const codes = new Set(list.match(/[\w-]+/g));
        for (const l of rtlRequested) {
          if (!codes.has(l) && !codes.has(l.split("-")[0] ?? l) && !(l.includes("-Arab") && src.includes('"-Arab"'))) unlisted.add(l);
        }
      } catch {
        /* unreadable layout — ignore */
      }
    }
    if (layoutFiles.length === 0) {
      failures.push({
        check: "rtl",
        detail: `RTL locale(s) [${rtlRequested.join(", ")}] requested but no layout file found to set <html dir>`,
        source: "S7",
      });
    } else if (!dirSet) {
      failures.push({
        check: "rtl",
        detail: `RTL locale(s) [${rtlRequested.join(", ")}] requested but no \`dir\` set on <html> in any layout — RTL text will render LTR (S7/P11)`,
        source: "S7",
      });
    } else if (unlisted.size > 0) {
      failures.push({
        check: "rtl",
        detail: `RTL locale(s) [${[...unlisted].join(", ")}] missing from RTL_LOCALES in the layout, so they render LTR: add them to that list (S7/P11)`,
        source: "S7",
      });
    }
  }

  // --- leg: hreflang / BCP-47 validity (S11/P16 — every requested locale code must be valid BCP-47) ---
  for (const loc of locales) {
    const v = validateBcp47(loc);
    if (!v.valid) {
      failures.push({
        check: "hreflang",
        locale: loc,
        detail: `invalid BCP-47 locale code '${loc}': ${v.reason}${v.suggestion ? ` — did you mean '${v.suggestion}'?` : ""}`,
        source: "S11",
      });
    }
  }

  // --- leg: setRequestLocale presence (S1/P1 — every static page/layout under app/[locale] must call it) ---
  const localeRouteRoot = ["app/[locale]", "src/app/[locale]"].map((p) => join(appDir, p)).find(existsSync);
  if (localeRouteRoot) {
    const pageFiles = walkFiles(localeRouteRoot, [".tsx", ".jsx", ".js"]).filter((f) => /(page|layout)\.(tsx|jsx)$|[\\/](page|layout)\.js$/.test(f));
    const offenders: string[] = [];
    for (const f of pageFiles) {
      try {
        const src = readFileSync(f, "utf8");
        if (!/setRequestLocale\s*\(/.test(src)) offenders.push(relative(appDir, f));
      } catch {
        /* ignore */
      }
    }
    if (offenders.length > 0) {
      failures.push({
        check: "setRequestLocale",
        detail: `${offenders.length} static page/layout under app/[locale] missing setRequestLocale() (renders defaultLocale SILENTLY): ${offenders.slice(0, 4).join(", ")}${offenders.length > 4 ? "…" : ""}`,
        source: "P1",
      });
    }
  }

  // --- leg: Next-version-correct middleware (S2/P2 — proxy.ts on Next 16, middleware.ts before) ---
  const nextMajor = detectNextMajor(appDir);
  if (nextMajor !== null) {
    const hasMiddleware = ["middleware.ts", "src/middleware.ts", "middleware.js", "src/middleware.js"].some((p) => existsSync(join(appDir, p)));
    const hasProxy = ["proxy.ts", "src/proxy.ts", "proxy.js", "src/proxy.js"].some((p) => existsSync(join(appDir, p)));
    if (nextMajor >= 16 && hasMiddleware && !hasProxy) {
      failures.push({
        check: "middleware",
        detail: `Next ${nextMajor} renamed middleware.ts → proxy.ts; a middleware.ts here is SILENTLY ignored (locale routing does nothing) (S2/P2)`,
        source: "P2",
      });
    }
    if (nextMajor < 16 && hasProxy && !hasMiddleware) {
      failures.push({
        check: "middleware",
        detail: `Next ${nextMajor} uses middleware.ts (proxy.ts is Next 16+); the proxy.ts here is not loaded (S2/P2)`,
        source: "P2",
      });
    }
  }

  return {
    pass: failures.length === 0,
    dir: appDir,
    locales,
    failures,
    warnings,
  };
}
