/**
 * Focused ICU MessageFormat 1 inspector — extracts the plural categories a message AUTHORS and flags the
 * specific authoring traps the parrot brain names: dashes in `select`/value names (P7), the lossy
 * apostrophe-escape that breaks French `l'` / English `<...>` through the AST round-trip (P8 / S8), and
 * missing plural categories for a target locale (P6 / S3, via plural.ts).
 *
 * DELIBERATELY NOT @formatjs/icu-messageformat-parser: P25 documents that FormatJS moved to platform-specific
 * native NAPI binaries that break in bare Node sandboxes (no musl binary, dropped platforms, 100x Windows perf
 * cliff). parrot's `check` runs in exactly such sandboxes, so we ship a small zero-dep inspector for the
 * traps the brain calls out rather than inheriting that cliff. We do NOT re-implement full ICU rendering —
 * runtime formatting is the runtime library's job (next-intl/`Intl.*`, O9).
 *
 * Shared by `parrot icu` and `parrot check` (the plural/format legs) + the unit tests.
 */

import type { PluralCategory } from "./plural.js";
import { pluralGap } from "./plural.js";

const VALID_CATEGORIES: readonly PluralCategory[] = ["zero", "one", "two", "few", "many", "other"];

/** One warning about an ICU message, keyed by a brain pitfall ID so the verdict is citable. */
export interface IcuWarning {
  /** The brain pitfall this maps to: P6 (missing categories), P7 (dash in select), P8 (apostrophe escape). */
  readonly pitfall: "P6" | "P7" | "P8";
  readonly message: string;
}

/** Structured result of inspecting one ICU message. */
export interface IcuInspection {
  readonly source: string;
  /** Plural categories the message authors (e.g. {one, other}). Empty if the message has no plural arg. */
  readonly pluralCategories: Set<PluralCategory>;
  /** Exact `=N` selectors present (e.g. `=0`), which are NOT plural categories and don't satisfy them. */
  readonly exactSelectors: number[];
  /** Whether the message contains a `plural`/`selectordinal` argument at all. */
  readonly hasPlural: boolean;
  /** Whether the message contains a `select` argument. */
  readonly hasSelect: boolean;
  readonly warnings: IcuWarning[];
}

/**
 * Inspect an ICU message string. Locale is optional; when provided, missing-plural-category warnings (P6) are
 * computed against that locale's required categories (e.g. an `{one, other}` message warns for `pl`).
 */
export function inspectIcu(source: string, locale?: string): IcuInspection {
  const src = source ?? "";
  const warnings: IcuWarning[] = [];

  // `Intl` throws on a malformed tag (`pt_BR`). Report it as a P6 finding so the caller still gets a verdict.
  if (locale && /,\s*(?:plural|selectordinal)\s*,/.test(src)) {
    try {
      Intl.getCanonicalLocales(locale);
    } catch {
      warnings.push({
        pitfall: "P6",
        message: `cannot check plural categories: '${locale}' is not a valid locale tag (use '-', not '_', e.g. pt-BR) (P6/S3)`,
      });
      locale = undefined;
    }
  }

  const pluralCategories = new Set<PluralCategory>();
  const exactSelectors: number[] = [];

  // --- plural / selectordinal arguments: {count, plural, one {…} few {…} other {…}} ---
  // Each argument is judged on its OWN branches: a complete plural must not mask an incomplete one beside it.
  const pluralArgs = branchArguments(src, "plural|selectordinal");
  const hasPlural = pluralArgs.length > 0;
  for (const arg of pluralArgs) {
    const authored = new Set<PluralCategory>();
    for (const selector of arg.selectors) {
      if (isPluralCategory(selector)) {
        authored.add(selector);
        pluralCategories.add(selector);
      } else if (/^=\d+$/.test(selector)) {
        exactSelectors.push(Number(selector.slice(1)));
      }
    }
    // P6 — missing categories for the target locale (the silent Polish/Arabic plural bug).
    if (locale) {
      const gap = pluralGap(authored, locale, arg.type);
      if (!gap.complete) {
        warnings.push({
          pitfall: "P6",
          message:
            `missing plural categor${gap.missing.length === 1 ? "y" : "ies"} ` +
            `[${gap.missing.join(", ")}] for locale '${locale}' — ` +
            `'${locale}' renders the wrong form SILENTLY without ${gap.missing.length === 1 ? "it" : "them"} (P6/S3)`,
        });
      }
    }
  }

  // --- select arguments: {gender, select, male {…} female {…} other {…}} ---
  const selectArgs = branchArguments(src, "select");
  const hasSelect = selectArgs.length > 0;
  // P7 — a dash in a select value name is invalid ICU (value names are alphanumeric+underscore only).
  // Catches the classic "map a locale code (`en-GB`) into a select" footgun, in any branch.
  for (const name of selectArgs.flatMap((arg) => arg.selectors)) {
    if (name.includes("-")) {
      warnings.push({
        pitfall: "P7",
        message:
          `select value name '${name}' contains a dash — ICU select/value names are ` +
          `alphanumeric+underscore only; replace '-' with '_' (e.g. en-GB → en_GB) before using a locale ` +
          `code in a select (P7)`,
      });
    }
  }

  // --- P8 — lossy apostrophe escaping (French l', English it's, and <...>-shaped literals) ---
  // ICU uses a single quote to escape literal braces ('{name}'); a stray apostrophe in prose can accidentally
  // start/end an escape and mangle the message. A `<...>`-shaped substring additionally trips FormatJS's
  // AST round-trip (#6593 INVALID_TAG, S8). We FLAG (not rewrite) — surgical.
  // l'été, it's (between letters), or l'{city} (before a brace, where it really opens an escape). A quoted
  // single brace ('{') is a deliberate escape.
  const hasLoneApostrophe = /\p{L}'(?:\p{L}|[{}](?!'))/u.test(src);
  const hasAngleLiteral = /<[^>]+>/.test(src);
  if (hasLoneApostrophe || hasAngleLiteral) {
    const bits: string[] = [];
    if (hasLoneApostrophe) bits.push("a prose apostrophe (French `l'`, English `it's`) can accidentally begin an ICU escape");
    if (hasAngleLiteral) bits.push("a `<...>`-shaped literal is lossy through FormatJS's AST round-trip (INVALID_TAG, S8)");
    warnings.push({
      pitfall: "P8",
      message: `${bits.join("; ")} — escape robustly and test the round-trip in apostrophe-heavy locales (P8)`,
    });
  }

  return { source: src, pluralCategories, exactSelectors, hasPlural, hasSelect, warnings };
}

/**
 * List every argument of the given kind with its own branch selectors. A nested argument is its own entry.
 * `type` only has a meaning for the plural kinds.
 */
function branchArguments(
  src: string,
  kinds: "plural|selectordinal" | "select",
): { type: "cardinal" | "ordinal"; selectors: string[] }[] {
  // Drop quoted text (`'{'`, `'{{'`) so its braces cannot unbalance the walk; `''` is a plain apostrophe.
  const text = src.replace(/''|'[{}](?:''|[^'])*'?/g, "");
  const args: { type: "cardinal" | "ordinal"; selectors: string[] }[] = [];
  const branchStarts = new Set<number>();
  const argRe = /\{[^{}]*,\s*(plural|selectordinal|select)\s*,/g;
  for (let m = argRe.exec(text); m !== null; m = argRe.exec(text)) {
    if (branchStarts.has(m.index)) continue; // `other {noun, plural, feminine}` is the text of a branch
    const selectors: string[] = [];
    let depth = 0;
    let token = "";
    for (let i = argRe.lastIndex; i < text.length && depth >= 0; i++) {
      const ch = text.charAt(i);
      if (ch === "{") {
        // The last word before a top-level `{` is the selector (skips `offset:1`).
        if (depth === 0) {
          selectors.push(token.trim().split(/\s+/).pop() ?? "");
          branchStarts.add(i);
        }
        depth++;
        token = "";
      } else if (ch === "}") {
        depth--;
      } else if (depth === 0) {
        token += ch;
      }
    }
    if (kinds.split("|").includes(m[1] ?? "")) args.push({ type: m[1] === "selectordinal" ? "ordinal" : "cardinal", selectors });
  }
  return args;
}

/** Whether a string token is a recognized CLDR plural category keyword. */
export function isPluralCategory(token: string): token is PluralCategory {
  return (VALID_CATEGORIES as readonly string[]).includes(token);
}

/** A name in FormatJS, the parser under next-intl: no space and no punctuation. */
const ICU_NAME = /[^\p{White_Space}\p{Pattern_Syntax}]*/uy;
const NEVER_CLOSED = "a `{` is never closed";

/**
 * Why FormatJS, the parser under next-intl, cannot read a message, or undefined when it can. The reader then sees the
 * key in place of the text. Quoted literals (`'{'`) and a stray top-level `}` are plain text in ICU.
 */
export function icuSyntaxFault(message: string): string | undefined {
  let i = 0;
  const peek = (): string => message.charAt(i);
  const space = (): void => {
    while (/\s/.test(peek())) i++;
  };
  const name = (): string => {
    ICU_NAME.lastIndex = i;
    const found = ICU_NAME.exec(message)?.[0] ?? "";
    i += found.length;
    return found;
  };
  /** Pass a `'`, and the quoted text that it opens. */
  const quote = (inPlural: boolean): void => {
    const opens = /[{}<>]/.test(message.charAt(i + 1)) || (inPlural && message.charAt(i + 1) === "#");
    i += message.charAt(i + 1) === "'" ? 2 : 1;
    if (!opens) return;
    while (i < message.length && (peek() !== "'" || message.charAt(i + 1) === "'")) i += peek() === "'" ? 2 : 1;
    i++;
  };
  /** Read to the end, or to the `}` of the branch that the text stands in. */
  const text = (nested: boolean, inPlural: boolean): string | undefined => {
    while (i < message.length) {
      if (peek() === "}" && nested) return undefined;
      if (peek() === "'") quote(inPlural);
      else if (peek() === "{") {
        const fault = argument();
        if (fault) return fault;
      } else i++;
    }
    return nested ? NEVER_CLOSED : undefined;
  };
  const argument = (): string | undefined => {
    i++;
    space();
    if (peek() === "}") return "`{}` names no value";
    const arg = name();
    space();
    if (i >= message.length) return NEVER_CLOSED;
    if (peek() === "}" && arg) {
      i++;
      return undefined;
    }
    if (!arg) return "a `{` is not followed by a name";
    if (peek() !== ",") return `\`{${arg}\` goes on without a \`,\` or a \`}\`: a name is one word without punctuation`;
    i++;
    space();
    const type = name();
    space();
    if (/^(?:number|date|time)$/.test(type)) {
      for (let depth = 0; i < message.length; ) {
        if (peek() === "'") quote(false);
        else if (peek() === "}" && depth-- === 0) {
          i++;
          return undefined;
        } else if (message.charAt(i++) === "{") depth++;
      }
      return NEVER_CLOSED;
    }
    if (!/^(?:plural|selectordinal|select)$/.test(type)) {
      return type ? `'${type}' in \`{${arg}, ${type}\` is not a kind of value` : `\`{${arg},\` names no kind of value`;
    }
    if (peek() !== ",") return i >= message.length ? NEVER_CLOSED : `{${arg}, ${type}} has no branches`;
    i++;
    space();
    const offset = /^offset:\s*-?\d+/.exec(message.slice(i));
    if (offset && type !== "select") i += offset[0].length;
    const branches: string[] = [];
    for (;;) {
      space();
      const exact = type === "select" ? undefined : /^=-?\d+/.exec(message.slice(i))?.[0];
      if (exact) i += exact.length;
      const selector = exact ?? name();
      if (!selector) break;
      space();
      if (i >= message.length) return NEVER_CLOSED;
      if (peek() !== "{") return `the branch '${selector}' of '${arg}' does not open with a \`{\``;
      i++;
      const fault = text(true, type !== "select");
      if (fault) return fault;
      i++;
      branches.push(selector);
    }
    if (i >= message.length) return NEVER_CLOSED;
    if (peek() !== "}") return `the branches of '${arg}' hold a \`${peek()}\` that does not belong there`;
    i++;
    return branches.includes("other") ? undefined : `{${arg}, ${type}} has no 'other' branch`;
  };
  return text(false, false);
}
