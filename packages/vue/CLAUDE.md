# @isorouter/vue

Vue 3 adapter over `@isorouter/core`. Behaviour and edge cases:
[ARCHITECTURE.md](./ARCHITECTURE.md).

## Map

- `src/index.ts`: public exports. Anything not listed there is internal.
- `src/createRouter.ts`: `createRouter`, core's factory with the component type
  fixed.
- `src/composables.ts`: `useRouterState`, `useParams`, `useLocation`,
  `useMetadata`, `useRouter`, `useNavigate`.
- `src/RouterView.ts`: provider, lifecycle and fallback slots.
- `src/Outlet.ts`, `src/Link.ts`: nested rendering and links.
- `src/context.ts`: `RouterKey`, `DepthKey`, `injectRouter` (internal).
- `src/types.ts`: `Register`, `RegisteredRouter`, `AnyVueRouter`.
- `test/`: `components.test.ts`, `composables.test.ts`, shared code in
  `helpers/`, type tests in `types/`.
- `e2e/`: fixture app and Playwright specs, on port 5275.

## Commands

```sh
npm run build -w @isorouter/core    # first, if core changed
npm run build -w @isorouter/vue
npm run check -w @isorouter/vue
npm run test -w @isorouter/vue
npm run test:e2e -w @isorouter/vue
```

## Pitfalls

- In tests, create routers with `createTestRouter` from `test/helpers/router.ts`.
  It applies `markRaw`; without it, test-utils wraps the router in a proxy and
  its `#private` methods throw.
- The exports `Link` and `Outlet` have the component names `RouterLink` and
  `RouterOutlet`. Only the export names can be imported.
- Without a `Register` augmentation, `useNavigate()` accepts no path at all: its
  parameter type is `never`.
