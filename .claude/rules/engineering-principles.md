# Engineering principles

## Ground every claim

- Read the symbol before you describe, call or change it. Do not infer an API
  from its name, from another router, or from another adapter.
- Separate what you verified (read it, ran it) from what you assume, and say
  which is which.
- If a behaviour has no test and matters to the answer, run a small probe
  instead of reasoning about it.
- Cite a file and symbol, not a line number. Line numbers go stale.

## Design

- Keep the core small and framework-free. New behaviour belongs in the core
  only if every adapter needs it; otherwise it belongs in the app.
- Adapters translate the core store into a framework's own primitive. They do
  not add routing logic.
- Prefer the platform: the Navigation API, `URL` and `AbortSignal` over custom
  equivalents.
- No new runtime dependencies in published packages without asking first.
- Fix causes, not symptoms. If a fix is out of scope, report it; do not bury a
  workaround.

## Scope

- One logical change per PR. Mention unrelated problems instead of fixing them
  on the side.
- The public API is whatever a package's `src/index.ts` exports. Changing it
  needs a changeset, a README update and the matching docs page.
- Commit messages follow Conventional Commits (`feat(core): …`, `fix: …`,
  `docs: …`) and never carry `Co-Authored-By` lines.
