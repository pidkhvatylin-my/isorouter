# @isorouter/react

React adapter over `@isorouter/core`. Behaviour and edge cases:
[ARCHITECTURE.md](./ARCHITECTURE.md).

## Map

- `src/index.ts`: public exports. Anything not listed there is internal.
- `src/createRouter.ts`: `createRouter`, core's factory with the component type
  fixed.
- `src/hooks.ts`: `useRouterState`, `useParams`, `useLocation`, `useMetadata`,
  `useRouter`, `useNavigate`.
- `src/Router.tsx`: provider, lifecycle and fallback rendering.
- `src/Outlet.tsx`, `src/Link.tsx`: nested rendering and links.
- `src/context.ts`: `RouterContext`, `DepthContext`, `useRouterInstance`
  (internal).
- `src/types.ts`: `Register`, `RegisteredRouter`, `AnyReactRouter`.
- `test/`: `components.test.tsx`, `hooks.test.tsx`, shared routes in
  `fixtures.tsx`, type tests in `types/`.
- `e2e/`: fixture app and Playwright specs, on port 5274.

## Commands

```sh
npm run build -w @isorouter/core    # first, if core changed
npm run build -w @isorouter/react
npm run check -w @isorouter/react
npm run test -w @isorouter/react
npm run test:e2e -w @isorouter/react
```

## Pitfalls

- Without a `Register` augmentation, `useNavigate()` accepts no path at all: its
  parameter type is `never`.
- Dev dependencies use React 18, while `demos/react` uses React 19.
- The e2e fixture imports the internal `RouterContext` to render links outside
  `<Router>`. Users cannot import it, so do not copy it into docs.
