/**
 * Stop: remind once per session when a published package's src/ has
 * uncommitted changes but no changeset does.
 */
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readInput } from "./lib.mjs";

const input = readInput();
const session = String(input.session_id ?? "unknown").replace(/[^\w-]/g, "");
const marker = join(tmpdir(), `isorouter-changeset-reminder-${session}`);

if (input.stop_hook_active || existsSync(marker)) process.exit(0);

const git = (...args) =>
  execFileSync("git", args, {
    cwd: input.cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trimEnd();

try {
  const cwd = git("rev-parse", "--show-toplevel");
  const changed = git("-C", cwd, "status", "--porcelain", "-uall")
    .split("\n")
    .map((line) => line.slice(3));
  const packages = new Set(
    changed.flatMap(
      (path) =>
        /packages\/(core|react|vue|svelte)\/src\//.exec(path)?.[1] ?? [],
    ),
  );
  const hasChangeset = changed.some((path) =>
    /^\.changeset\/(?!README\.md$)[^/]+\.md$/.test(path),
  );

  if (packages.size > 0 && !hasChangeset) {
    writeFileSync(marker, "");
    console.log(
      JSON.stringify({
        decision: "block",
        reason:
          `src/ changed in ${[...packages].join(", ")} without a changeset. ` +
          "If published behaviour or types changed, add one (skill: " +
          "update-changelog). If not, say so in one line and finish.",
      }),
    );
  }
} catch {
  // Not a git checkout, or git is unavailable: nothing to remind about.
}
