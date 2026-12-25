/** Shared helpers for the Claude Code hooks in this folder. */
import { readFileSync } from "node:fs";

/** Hook payload from stdin; `{}` when it is missing or malformed. */
export function readInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return {};
  }
}

/** Deny a PreToolUse call and tell Claude what to do instead. */
export function deny(reason) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason,
      },
    }),
  );
  process.exit(0);
}
