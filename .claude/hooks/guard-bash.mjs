/**
 * PreToolUse (Bash): block commands this repo never wants.
 * A guard against slips, not a sandbox: it does not parse shell fully.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { deny, readInput } from "./lib.mjs";

const input = readInput();
const command = input.tool_input?.command ?? "";

/** npm options that take their value as a separate word. */
const NPM_VALUE_OPTIONS =
  /^(-w|-C|--(workspace|prefix|tag|access|otp|registry|userconfig|loglevel))$/;

/** Words that may stand before the command the shell actually runs. */
const PREFIX = /^(\w+=.*|npx|corepack|sudo|time|env|then|do|else|!|\{)$/s;

/**
 * Split a script into commands, each a list of unquoted words. Quoted text
 * stays one word, so prose that merely mentions a command (a commit message,
 * an echo) is not mistaken for running it.
 */
function parse(script) {
  const code = script
    .replace(/\\\n/g, " ")
    // Drop heredoc bodies.
    .replace(
      /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\s|$|\))/g,
      "$3",
    );
  const commands = [[]];

  for (const [token] of code.matchAll(
    /[;&|()\n]|(?:'[^']*'|"(?:\\.|[^"\\])*"|\\.|[^\s;&|()'"\\])+|['"]/g,
  )) {
    if (/^[;&|()\n]$/.test(token)) commands.push([]);
    else
      commands
        .at(-1)
        .push(
          token.replace(
            /'([^']*)'|"((?:\\.|[^"\\])*)"/g,
            (_, single, double) => single ?? double,
          ),
        );
  }

  return commands.map((words) => {
    const start = words.findIndex((word) => !PREFIX.test(word));
    return start === -1 ? [] : words.slice(start);
  });
}

function npmSubcommand(args) {
  for (let i = 0; i < args.length; i++) {
    if (NPM_VALUE_OPTIONS.test(args[i])) i++;
    else if (!args[i].startsWith("-")) return args[i];
  }
}

/** Files that `sed -i` would edit; empty when it does not edit in place. */
function sedTargets(args) {
  if (!args.some((arg) => /^(-[a-zA-Z]*i|--in-place)/.test(arg))) return [];

  const operands = [];
  let hasScript = false;
  for (let i = 0; i < args.length; i++) {
    if (/^(-[a-zA-Z]*[ef]|--expression|--file)$/.test(args[i])) {
      hasScript = true;
      i++;
    } else if (/^--(expression|file)=/.test(args[i])) hasScript = true;
    else if (!args[i].startsWith("-")) operands.push(args[i]);
  }
  return hasScript ? operands : operands.slice(1);
}

/** Text of the file given to `git commit -F`, or "" when there is none. */
function commitMessageFile(args) {
  let dir = input.cwd ?? process.cwd();
  const commit = args.indexOf("commit");
  if (commit === -1) return "";
  for (let i = 0; i < commit; i++)
    if (args[i] === "-C") dir = resolve(dir, args[i + 1]);

  for (let i = commit + 1; i < args.length; i++) {
    const match = /^(?:-[a-zA-Z]*?F|--file(?:=|$))(.*)$/.exec(args[i]);
    if (!match) continue;
    try {
      return readFileSync(resolve(dir, match[1] || args[i + 1]), "utf8");
    } catch {
      return ""; // stdin, a shell variable, or a file that does not exist yet
    }
  }
  return "";
}

function check(script) {
  for (const [name, ...args] of parse(script)) {
    if (name === "pnpm" || name === "yarn")
      deny("This repo uses npm workspaces. Use npm, never pnpm or yarn.");

    if (name === "npm" && npmSubcommand(args) === "publish")
      deny(
        "Never run a bare `npm publish`: it targets the `latest` dist-tag. " +
          "Releases go through `changeset publish` (see .claude/rules/release.md).",
      );

    if (
      name === "sed" &&
      sedTargets(args).some((file) =>
        /^(.*\/)?(CHANGELOG\.md|dist\/.*)$/.test(file),
      )
    )
      deny(
        "CHANGELOG.md files and dist/ are generated. Edit a changeset in " +
          ".changeset/ or the source in src/ instead.",
      );

    if (
      name === "git" &&
      /^\s*co-authored-by\s*:/im.test(commitMessageFile(args))
    )
      denyCoAuthor();

    if (/^(ba|z|da)?sh$/.test(name ?? "")) {
      const flag = args.findIndex((arg) => /^-[a-z]*c$/.test(arg));
      if (flag !== -1) check(args[flag + 1] ?? "");
    }
  }
}

function denyCoAuthor() {
  deny(
    "Commit messages in this repo never carry Co-Authored-By lines. Remove it.",
  );
}

if (
  /\bgit\b[^\n;&|]*\bcommit\b/.test(command) &&
  /co-authored-by\s*:/i.test(command)
)
  denyCoAuthor();

check(command);
