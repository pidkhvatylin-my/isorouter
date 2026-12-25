---
paths:
  - "packages/react/**"
  - "demos/react/**"
  - "docs/**/react.md"
---

# React rules

- Read router state through `useRouterState`, which wraps
  `useSyncExternalStore`. Never mirror a snapshot into `useState` or an effect.
- Supported range is React 18 and up, so do not use React 19-only APIs. `Link`
  uses `forwardRef` for that reason; keep it and its `displayName`.
- Hooks get the router from `useRouterInstance`, which throws outside
  `<Router>`. It is internal; the public hook is `useRouter`.
- Callbacks returned from hooks are memoised, like `useNavigate`.
- Effects must survive StrictMode's mount, unmount, mount cycle.

## Names that are easy to get wrong

- The active class prop is `activeClassName`. Vue and Svelte use `activeClass`.
- `<Router>` takes `notFound` and `loading` as nodes, but `error` as a function
  `(err) => ReactNode`.
- `Link`'s `href` is a plain `string`. Only `navigate` is typed against the
  routes.
