# Vue adapter architecture

## Purpose

Expose the core store to Vue through `shallowRef`, and render the matched
component chain. Routing logic stays in core.

## Flow

1. `createRouter` calls `createCoreRouter` with `VueComponentType` fixed. There is
   no wrapper object: users hold the core `Router`.
2. `RouterView` (`src/RouterView.ts`) provides the router and depth 0. It
   subscribes in `setup`, calls `start()` in `onMounted`, and `stop()` then
   unsubscribes in `onUnmounted`.
3. `useRouterState` (`src/composables.ts`) seeds a `shallowRef` with
   `getSnapshot()`, subscribes, and unsubscribes through `onScopeDispose`.
4. `RouterView` picks what to render: the `error` slot on an error, then
   `notFound` on not-found, then `blocked` on a blocked first load, then
   `components[0]`, then `loading`, then nothing.
5. `Outlet` injects its depth, renders `components[depth + 1]` and provides that
   depth to its subtree.

## Invariants

- Snapshots live in a `shallowRef`. Vue must not deep-proxy them or the router.
- Depth indexes `snapshot.components`, not the route chain. Routes without a
  component are absent from it, so they do not use up an outlet level.
- Each composable that reads state, plus each `Outlet` and `Link`, has its own
  subscription. `useRouter` and `useNavigate` have none.
- Composables throw `[isorouter] must be used within <RouterView>` without a
  provider.
- `useNavigate` returns a function that returns the `NavigationResult` from
  `navigate`, not `void`.

## Edge cases

- **Missing fallback slots.** On error, not-found and blocked, `components` is empty.
  If the matching slot is absent, `loading` renders instead, or nothing.
- **`loading` between pages.** The previous components stay while navigating, so
  `loading` shows only when there is nothing to keep: before the first commit,
  or when leaving an error or not-found state.
- **Changing the `router` prop is not supported.** `setup` provides and
  subscribes to the first router, and the new one is never started. On unmount
  `stop()` goes to the new one, so the first keeps its `navigate` listener.
- **`Link` attributes.** They fall through to the `<a>`: `class` merges with the
  active class, and a caller's `aria-current` replaces the computed one. A
  template `ref` yields the component instance, so use `$el` for the anchor.
- **`Link` matching.** It uses core's `isActive`: see
  [navigation](../core/architecture/navigation.md).
- **Unregistered router.** Without `Register`, `RegisteredRouter` falls back to
  `AnyVueRouter`, whose `navigate` parameter is `never`.

## Tests

`test/components.test.ts`:

- "starts the router on mount and stops + unsubscribes on unmount"
- "renders the loading slot before the first commit settles"
- "renders the notFound slot for an unmatched path"
- "renders the blocked slot when the first load is blocked"
- "renders the error slot with the thrown error"
- "renders a nested child inside its parent's outlet"
- "renders <a href>, applies activeClass + aria-current, respects exact, and updates after navigation"

`test/composables.test.ts`:

- "seeds a shallowRef with the current snapshot and updates it on commit"
- "stops updating once the host component is unmounted"
- "throws when used outside <RouterView>"

Untested: `loading` as the fallback for a missing `error` or `notFound`, three or
more outlet levels, routes without a component, swapping the `router` prop,
`Link` attribute fallthrough, an unregistered `useNavigate`.
