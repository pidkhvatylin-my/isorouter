/** PostToolUse (Edit|Write): run the owning package's Prettier on the file. */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";

import { readInput } from "./lib.mjs";

const file = readInput().tool_input?.file_path ?? "";
const match = /^(.*)[\\/]packages[\\/]([^\\/]+)[\\/]/.exec(file);

if (match && existsSync(file)) {
  const [, root, name] = match;
  const pkg = join(root, "packages", name);
  const prettier = join(root, "node_modules/prettier/bin/prettier.cjs");

  // Run from the package so its .prettierrc and .prettierignore apply.
  // Never blocks: a syntax error mid-edit is `npm run check`'s job.
  if (existsSync(prettier) && existsSync(join(pkg, ".prettierrc")))
    spawnSync(
      process.execPath,
      [prettier, "--write", "--ignore-unknown", relative(pkg, file)],
      { cwd: pkg, stdio: "ignore", timeout: 25_000 },
    );
}
