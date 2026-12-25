---
paths:
  - "packages/svelte/**"
  - "demos/svelte/**"
  - "docs/**/svelte.md"
---

# Svelte rules

- Svelte 5 only: `$props`, `$derived`, snippets with `{@render}`. No `export let`,
  `$:`, slots or stores.
- Reactivity comes from `createSubscriber` in
  `packages/svelte/src/reactive.svelte.ts`. Do not add an `$effect` that copies
  router state.
- A new reactive member of `SvelteRouter` must read `this.current` first, so it
  registers the subscription. Members that only delegate must not.
- Files that use runes need a `.svelte.ts` suffix, tests included.
- `svelte-package` builds this package, not rolldown, and `svelte-check`
  replaces `tsc --noEmit` in `check`.

## Names that are easy to get wrong

- There are no hooks. Use the `SvelteRouter` returned by `createRouter`, or
  `getRouter()` during component initialisation.
- State is `router.current` (the whole snapshot, so params are
  `router.current.params`) and `router.metadata`.
  `subscribe`, `getSnapshot` and `routes` are not exposed.
- The active class prop is `activeClass`. React uses `activeClassName`.
- `error` is a snippet that receives the error directly; `notFound` and
  `loading` are snippets without arguments.
