@AGENTS.md

# parrot: Claude Code notes

[AGENTS.md](AGENTS.md), imported above, is the one source of instructions for every coding agent. This file adds
only what Claude Code uses. Persona: `identity/SOUL.md`.

## MCP servers

- **`.mcp.json`** is safe for anyone who clones the repository: parrot's own server from GitHub through npx, and
  context7. No secrets, no local paths.
- **`.mcp.dev.json`** holds the maintainer's set: `parrot-local` (the built `dist/mcp/server.js`, so run
  `pnpm build` first), `github` (needs `GITHUB_PERSONAL_ACCESS_TOKEN`), `context7`, and `obsidian` (path relative
  to this repository). Load the set with `claude --mcp-config .mcp.dev.json`; add `--strict-mcp-config` to load
  only that set. parrot's server reads no credentials.

## Hooks

`.claude/settings.json` wires three `PreToolUse` hooks through `$CLAUDE_PROJECT_DIR`:

- `.claude/hooks/i18n-string-gate.js` on `Write|Edit|MultiEdit`: exits 2, which blocks the edit, when it adds a
  hardcoded user-facing string (same gaps as `extract`), or code that looks like one, such as `a > b && c < d`, to a `.tsx` or `.jsx` file, or a literal value for a secret-shaped key in `.mcp.json`.
  The secret check works on a full `Write` only: an `Edit` fragment is not valid JSON, so it passes. It does not cover
  `.mcp.dev.json`. Check both by eye.
  The plugin ships the same hook through `hooks/hooks.json`.
- `.claude/hooks/protect-secrets.cjs` on `Read|Edit|Write|Bash|Grep|NotebookEdit` (from the Energy template): denies
  reading or writing key files such as `.env`.
- `.claude/hooks/block-dangerous-commands.cjs` on `Bash` (from the Energy template): denies commands such as a force
  push, `git reset --hard` and `rm -rf ~`.

After a change to either `.cjs` guard, run `node --test .claude/hooks/check-guards.mjs`.
`.claude/hooks/package.json` marks the `.js` hook CommonJS, because the repository's `package.json` sets
`"type": "module"`.

## Sub-agents

- `.claude/agents/i18n-correctness-auditor.md`: audits an implementation for the bugs English hides (plurals in
  `pl` and `ar`, right-to-left layout, hreflang, missing `setRequestLocale`).
- `.claude/agents/i18n-migration-planner.md`: plans a library migration, or a first wiring, as a full
  component-surface refactor.

The other files in `.claude/` (two read-only reviewers, `performance-analyzer` and `security-reviewer`, the skills, the
rules and the two guards) came from the Energy template; only the two above and `i18n-string-gate.js` are parrot's own.
The older template files are in `archive/2026-12-25-lean-harness/`.

## Model routing

Chats use 1M context and max effort, on the default model (`core.md`). The exception to "unset": parrot's two sub-agents
and the RSI workflow (`workflows/rsi.workflow.js`), with anything it spawns, name the alias `opus`. Commit trailers name
the model.

## Push

Push a branch and open a pull request. A person reviews every change before it is merged (`CONTRIBUTING.md`).
