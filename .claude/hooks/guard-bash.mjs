/**
 * PreToolUse (Bash): block commands this repo never wants.
 * A guard against slips, not a sandbox: it does not parse shell fully.
 */
import { deny, readInput } from "./lib.mjs";

const command = readInput().tool_input?.command ?? "";

// Drop heredoc bodies, then quoted strings, so prose that merely mentions a
// command (a commit message, an echo) is not mistaken for running it.
const code = command
  .replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|$|\))/g, "$3")
  .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '""');

/** Matches `name` where the shell would run it, after env vars or a runner. */
const runs = (name) =>
  new RegExp(
    String.raw`(?:^|[;&|(\n])\s*(?:\w+=\S*\s+)*(?:(?:npx|corepack|sudo|time)\s+)*${name}(?=\s|$|[;&|)])`,
  ).test(code);

if (runs("(?:pnpm|yarn)"))
  deny("This repo uses npm workspaces. Use npm, never pnpm or yarn.");

if (runs(String.raw`npm\s+(?:-\S+\s+(?:@isorouter\/\S+\s+)?)*publish`))
  deny(
    "Never run a bare `npm publish`: it targets the `latest` dist-tag. " +
      "Releases go through `changeset publish` (see .claude/rules/release.md).",
  );

if (
  /\bgit\b[^\n;&|]*\bcommit\b/.test(command) &&
  /co-authored-by\s*:/i.test(command)
)
  deny(
    "Commit messages in this repo never carry Co-Authored-By lines. Remove it.",
  );
