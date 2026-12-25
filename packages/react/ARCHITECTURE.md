# React adapter architecture

## Purpose

Expose the core store to React through `useSyncExternalStore`, and render the
matched component chain. Routing logic stays in core.

## Flow

1. `createRouter` calls `createCoreRouter` with `ReactComponentType` fixed. There
   is no wrapper object: users hold the core `Router`.
2. `Router` (`src/Router.tsx`) provides the router and depth 0, calls `start()`
   in an effect and `stop()` in its cleanup.
3. `useRouterState` (`src/hooks.ts`) passes `subscribe` and `getSnapshot` to
   `useSyncExternalStore`, with `getSnapshot` again as the server snapshot.
4. `RouterView` (internal) picks what to render: the `error` prop on an error,
   then `notFound` on not-found, then `blocked` on a blocked first load, then
   `components[0]`, then `loading`, then nothing.
5. `Outlet` reads its depth from context, renders `components[depth + 1]` and
   provides that depth to its subtree.

## Invariants

- Depth indexes `snapshot.components`, not the route chain. Routes without a
  component are absent from it, so they do not use up an outlet level.
- Every hook that reads state, plus `Outlet` and `Link`, subscribes to the whole
  snapshot. There are no selectors. `useRouter` and `useNavigate` do not
  subscribe.
- Hooks throw `[isorouter] hooks must be used within <Router>` without a
  provider.
- `useNavigate` returns a stable callback per router. It returns the
  `NavigationResult` from `navigate`, not `void`.

## Edge cases

- **Missing fallback props.** On error, not-found and blocked, `components` is empty.
  If the matching prop is absent, `loading` renders instead, or nothing.
- **`loading` between pages.** The previous components stay while navigating, so
  `loading` shows only when there is nothing to keep: before the first commit,
  or when leaving an error or not-found state.
- **`Link` props.** Remaining props are spread last, so a caller's
  `aria-current` replaces the computed one, even when it is `undefined`.
- **`Link` matching.** It uses core's `isActive`: see
  [navigation](../core/architecture/navigation.md).
- **StrictMode.** The double effect runs start, stop, start, so the first commit
  and its guards can run twice in development.
- **SSR.** Effects do not run on the server, so only `loading` can render there.
  SSR is not a tested use.
- **Unregistered router.** Without `Register`, `RegisteredRouter` falls back to
  `AnyReactRouter`, whose `navigate` parameter is `never`. A registered type that
  is not assignable falls back silently too.

## Tests

`test/components.test.tsx`:

- "starts the router on mount and stops it on unmount"
- "does not leak a subscription when effects double-fire"
- "renders the loading prop before the first commit"
- "renders null for a not-found status when no notFound prop is given"
- "renders the blocked prop when the first load is blocked"
- "renders null for an error status when no error prop is given"
- "renders a 2-level nested route parent -> child"
- "merges className with activeClassName and sets aria-current when active"

`test/hooks.test.tsx`:

- "returns the current snapshot and re-renders on commit without tearing"
- "returns a referentially stable callback that forwards to router.navigate"

The two "renders null" tests pass no `loading` prop either.

Untested: `loading` as the fallback for a missing `error` or `notFound`, three or
more outlet levels, routes without a component, swapping the `router` prop,
overriding `aria-current`, an unregistered `useNavigate`.
