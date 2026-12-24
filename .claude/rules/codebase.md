---
paths:
  - "packages/*/src/**"
---

# Source code rules

## Invariants

- **Snapshots are immutable.** Core state changes only through `#emit`, which
  creates a new object. Never mutate a snapshot or anything in it: React
  compares by `Object.is`, so a mutation is invisible.
- **No DOM side effects in core.** It carries `metadata` but never applies it.
  Setting `document.title` is the app's job.
- **Check for abort after every `await`** in the commit path, so a superseded
  navigation cannot publish state.
- **Guard redirects stay same-origin.** Do not weaken the origin check in
  `#commit`: redirect strings may come from user input.
- **Adapters stay equivalent.** A behaviour change in one adapter applies to
  all three, or the difference is documented in each `ARCHITECTURE.md`.

## Style

- Package source uses named exports only, and every public symbol goes through `src/index.ts`.
- Relative imports have no extension, except `.svelte` components and
  `packages/test-utils/src/index.ts`, which uses `.js`. Type-only imports use `import type` or an
  inline `type`.
- Private class state uses `#private` fields.
- Errors shown to users start with `[isorouter]`.
- `any` is allowed only to erase the component or route type, where ESLint
  already exempts it: `src/types.ts` in core and React, and
  `src/reactive.svelte.ts` plus one inline disable in `src/types.ts` in Svelte.
  Vue has no exemption.
- Comments explain why, not what.
- `.d.ts` files for core, React and Vue come from a separate `tsc` pass. Do not
  switch to rolldown's `--dts`: it injects a deprecated `baseUrl`.
