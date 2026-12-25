# isorouter

A lightweight, framework-agnostic SPA router built on the browser Navigation
API: a pure-TypeScript core with zero framework dependencies, plus thin React,
Vue and Svelte adapters. Open source, with users on npm.

## Packages

npm workspaces monorepo, ESM-only. Each package has its own `CLAUDE.md` (map,
commands, pitfalls) and `ARCHITECTURE.md` (how and why it works).

- `packages/core`: `@isorouter/core`, the router. Per-feature docs are in
  `packages/core/architecture/`.
- `packages/react`, `packages/vue`, `packages/svelte`: the adapters.
- `packages/test-utils`: private, the `FakeNavigation` test double.
- `docs/`: the VitePress site. `demos/`: standalone apps, outside the
  workspaces, that install the **published** packages from npm.

## Commands

From the root, `npm run build` and `npm run check` cover every package. There
is no root `test` script:

```sh
npm run test --workspaces --if-present   # all unit tests
npm run test -w @isorouter/core          # one package
npm run test:e2e -w @isorouter/react     # needs `npx playwright install chromium` once
npm run docs:dev                         # docs site; docs:preview serves the last build
```

- Use npm, never pnpm or yarn.
- Node 22.13 or later (CI runs the version in `.nvmrc`) and TypeScript 6 or
  later, whose DOM library ships the Navigation API types.
- Adapters import core through its built `dist`. After editing `packages/core/src`,
  run `npm run build -w @isorouter/core`, or adapter checks and tests run
  against stale code.
- Build before `check`: `publint` inspects `dist`.

## Finding things

- If the `codebase-memory-mcp` tools are connected, use them first for
  structural questions (symbols, callers, dependencies). If they are not, use
  grep and read; do not look for the missing tool.
- Read the package's `ARCHITECTURE.md` before changing its behaviour.
- When a doc and the source disagree, the source wins. Fix the doc in the same
  change.

## Non-goals (do not propose these)

- No data fetching, loaders or cache.
- No History API fallback. The contract is the native Navigation API; the
  `@virtualstate/navigation` polyfill is opt-in and best-effort.

## Rules, skills, hooks

- `.claude/rules/` holds coding, testing, release and per-framework rules. Most
  load only when you touch matching files.
- Skills: `verify-package` before calling work done, `update-changelog` for
  published changes, `create-docs` for user docs, `sync-architecture` after
  changing `src/`, `create-pr` to open or update a pull request.
- Hooks block the common forms of: hand edits to package changelogs and `dist/`,
  pnpm/yarn, bare `npm publish`, and `Co-Authored-By` lines in commits. They
  guard against slips and can be bypassed, so follow the rules regardless.
- Other hooks run Prettier on edited files inside `packages/*`, and remind once
  per session when `src/` has uncommitted changes and the branch adds no
  changeset.
- `node scripts/check-ai-docs.mjs` verifies that the paths, scripts, symbols and
  test names these files mention exist, not that the prose is true. Run it after
  editing any of them.
