# @isorouter/svelte

Svelte 5 adapter over `@isorouter/core`. Behaviour and edge cases:
[ARCHITECTURE.md](./ARCHITECTURE.md).

## Map

- `src/index.ts`: public exports. Anything not listed there is internal.
- `src/reactive.svelte.ts`: `SvelteRouter`, the reactive wrapper, and
  `createRouter`.
- `src/Router.svelte`: provider, lifecycle and fallback snippets.
- `src/Outlet.svelte`, `src/Link.svelte`: nested rendering and links.
- `src/context.ts`: `getRouter` (public), `getOutletContext` and
  `setOutletContext` (internal).
- `src/types.ts`: `Register`, `RegisteredRouter`, `AnySvelteRouter`.
- `test/`: `components.test.ts`, `reactive.test.svelte.ts`, components in
  `fixtures/`, routes in `helpers/routes.ts`, type tests in `types/`.
- `e2e/`: fixture app and Playwright specs, on port 5276.

## Commands

```sh
npm run build -w @isorouter/core    # first, if core changed
npm run build -w @isorouter/svelte  # svelte-package, not rolldown
npm run check -w @isorouter/svelte  # svelte-check, not tsc
npm run test -w @isorouter/svelte
npm run test:e2e -w @isorouter/svelte
```

## Pitfalls

- Vitest needs the `browser` resolve condition in `vitest.config.ts`. Without it
  Svelte's server build loads and nothing renders.
- `tsconfig.typecheck.json` is only for vitest's type tests. `check` uses
  `tsconfig.json`.
- The e2e fixture imports the internal `setOutletContext` to give links
  outside `<Router>` a context. Users cannot import it, so do not copy it into
  docs.
- Without a `Register` augmentation, `getRouter().navigate()` accepts no path at
  all: its parameter type is `never`.
