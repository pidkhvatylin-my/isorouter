/**
 * Checks that the files written for AI agents (CLAUDE.md, ARCHITECTURE.md,
 * .claude/rules, .claude/skills) only mention things that exist: links, paths,
 * npm scripts, code identifiers, quoted test names and rule globs.
 *
 * It proves that names exist, not that the prose is true. Needs Node >= 22.
 */
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Real names that do not appear in this repo's code. */
const EXTERNAL_NAMES = new Set(
  // Changesets and npm config keys, platform and framework APIs, tool names.
  `fixed ignore publishConfig currentEntry entries transition traverseTo
   reload TypeError useState reactive ref pnpm yarn paths markRaw latest
   baseUrl major minor patch $el NPM_TOKEN
   any never string void undefined true false`.split(/\s+/),
);

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { cwd: root, encoding: "utf8" },
)
  .split("\n")
  .filter((file) => file && existsSync(join(root, file)));
const read = (file) => readFileSync(join(root, file), "utf8");

const docs = files.filter((file) =>
  /(^|\/)CLAUDE\.md$|^packages\/[^/]+\/(ARCHITECTURE\.md|architecture\/.+\.md)$|^\.claude\/(rules|skills)\/.+\.md$/.test(
    file,
  ),
);
const code = files.filter((file) =>
  /^(packages\/.+|docs\/\.vitepress\/.+)\.(ts|tsx|js|svelte|json)$|^package\.json$|^\.changeset\/.+\.json$/.test(
    file,
  ),
);
const words = new Set(
  code.flatMap((file) => read(file).match(/[\w$]+/g) ?? []),
);
const scripts = Object.fromEntries(
  files
    .filter((file) => /^(packages\/[^/]+\/)?package\.json$/.test(file))
    .map((file) => JSON.parse(read(file)))
    .map((pkg) => [pkg.name, Object.keys(pkg.scripts ?? {})]),
);

const problems = [];

for (const doc of docs) {
  const text = read(doc);
  const pkg = /^packages\/[^/]+/.exec(doc)?.[0];
  const report = (message) => problems.push(`${doc}: ${message}`);
  const exists = (path) =>
    [dirname(doc), pkg, "."].some(
      (base) => base !== undefined && existsSync(join(root, base, path)),
    );

  // Links: [text](./file.md)
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g))
    if (!/^(https?:|#)/.test(target)) {
      const path = join(root, dirname(doc), target.split("#")[0]);
      if (!existsSync(path)) report(`broken link ${target}`);
    }

  // Scripts: npm run x [-w @isorouter/y]
  for (const [, script, workspace] of text.matchAll(
    /npm run ([\w:-]+)(?:[^\n`]*?-w (@isorouter\/[\w-]+|…))?/g,
  )) {
    const everywhere = Object.values(scripts).flat();
    const known =
      workspace === undefined || workspace === "…"
        ? everywhere
        : (scripts[workspace] ?? []);
    if (!known.includes(script))
      report(`no script "${script}" in ${workspace ?? "any package"}`);
  }

  // Inline code: paths and identifiers. Fenced blocks are examples, so skip.
  const prose = text.replace(/^```[\s\S]*?^```/gm, "");
  for (const [, raw] of prose.matchAll(/`([^`\n]+)`/g)) {
    const isPath =
      /^\.?[\w@.-]+(\/[\w@.-]+)*(\/|\.(ts|tsx|js|mjs|json|md|svelte|yml))$/.test(
        raw,
      ) && !/(^|\/)dist(\/|$)/.test(raw);
    if (/^(\.\w+){2,}$/.test(raw)) continue; // an extension: .svelte.ts
    if (raw === ".changeset/pre/") continue; // appears after a prerelease
    if (isPath) {
      // Elsewhere, "test/x.ts" may mean any package's file; but a package doc
      // that says "src/x.ts" always means its own.
      const own = pkg !== undefined && raw.startsWith("src/");
      const found =
        exists(raw) ||
        (!own &&
          files.some((file) =>
            raw.endsWith("/")
              ? `/${file}`.includes(`/${raw}`)
              : `/${file}`.endsWith(`/${raw}`),
          ));
      if (!found) report(`no such path ${raw}`);
      continue;
    }
    const name = /^#?([A-Za-z_$][\w$]*)(\(\))?$/.exec(raw)?.[1];
    if (name && !words.has(name) && !EXTERNAL_NAMES.has(name))
      report(`unknown name ${raw}`);
  }

  // Quoted test names, listed as `- "name"` under "## Tests", must be in the
  // file named above the list.
  const section = /^## Tests\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(text)?.[1];
  let testFile;
  for (const line of (section ?? "").split("\n")) {
    const path = /^`([^`]+\.(?:test|spec)\.[\w.]+)`/.exec(line)?.[1];
    if (path) testFile = join(pkg ?? ".", path);
    const name = /^- "(.+)"$/.exec(line)?.[1];
    if (!name) continue;
    if (!testFile) report(`no test file named above "${name}"`);
    else if (!files.includes(testFile) || !read(testFile).includes(name))
      report(`no test named "${name}" in ${testFile}`);
  }

  // Rule scopes: every glob in `paths` must match something.
  if (doc.startsWith(".claude/rules/")) {
    const frontmatter = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
    for (const [, glob] of frontmatter.matchAll(/^\s+- "(.+)"$/gm)) {
      const [match] = globSync(glob, {
        cwd: root,
        exclude: (name) => name === "node_modules",
      });
      if (!match) report(`paths glob matches nothing: ${glob}`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s) in AI docs.`);
  process.exit(1);
}
console.log(
  `${docs.length} AI docs checked in ${relative(process.cwd(), root) || "."}: OK`,
);
