# Svelte adapter architecture

## Purpose

Expose the core store to Svelte 5 through `createSubscriber`, and render the
matched component chain. Routing logic stays in core.

## Flow

1. `createRouter` returns a `SvelteRouter` (`src/reactive.svelte.ts`). Unlike the
   other adapters it wraps the core `Router` in a private `#core` field.
2. `#track` comes from `createSubscriber`. Reading `current` inside an effect or
   template subscribes to core, and the subscription ends when the last reader
   is gone. This is separate from `start()` and `stop()`.
3. `Router.svelte` sets the context to depth 0 and the router, then starts in
   `onMount` and stops in its cleanup.
4. It picks what to render: the `error` snippet on an error, then `notFound` on
   not-found, then `blocked` on a blocked first load, then `components[0]`, then
   `loading`, then nothing.
5. `Outlet.svelte` renders `components[depth]` for its own depth, which is the
   context depth plus one, and provides that depth to its subtree.

## Invariants

- `current`, `metadata` and `isActive` are reactive because each reads
  `current`. `navigate`, `back`, `forward`, `start` and `stop` only delegate.
- `subscribe`, `getSnapshot`, `routes` and the core instance are not exposed.
- Reading outside a reactive scope returns the latest snapshot without
  subscribing.
- Depth indexes `snapshot.components`, not the route chain. Routes without a
  component are absent from it, so they do not use up an outlet level.

## Edge cases

- **Missing fallback snippets.** On error, not-found and blocked, `components` is
  empty.
  If the matching snippet is absent, `loading` renders instead, or nothing.
- **`loading` between pages.** The previous components stay while navigating, so
  `loading` shows only when there is nothing to keep: before the first commit,
  or when leaving an error or not-found state.
- **Changing the `router` prop is not supported.** `Router.svelte` reads from
  the new router, which is never started, so the screen goes blank. The context
  keeps the first one for `Outlet` and `Link`. On unmount `stop()` goes to the
  new one, so the first keeps its `navigate` listener.
- **`Link` outside `<Router>`** renders a plain link that is never active.
  `getRouter()` and `Outlet` have no such guard and throw a `TypeError`.
- **`Link` props.** Remaining props are spread last, so a caller's
  `aria-current` replaces the computed one.
- **`Link` matching.** It uses core's `isActive`: see
  [navigation](../core/architecture/navigation.md).
- **SSR.** `onMount` does not run on the server, so only `loading` can render
  there. SSR is not a tested use.
- **Unregistered router.** Without `Register`, `RegisteredRouter` falls back to
  `AnySvelteRouter`, whose `navigate` parameter is `never`.

## Tests

`test/reactive.test.svelte.ts`:

- "returns a referentially stable snapshot between commits"
- "re-runs an $effect that reads current on every commit"
- "stops re-running the effect once the reactive scope is disposed"
- "exposes the merged metadata and updates it across navigations"

`test/components.test.ts`:

- "starts the router on mount and stops it on unmount"
- "renders the loading snippet before the first commit"
- "renders nothing for a not-found status when no notFound snippet is given"
- "renders the blocked snippet when the first load is blocked"
- "renders error(err) via the error snippet when the route status is 'error'"
- "renders a 2-level nested route parent -> child"
- "uses a custom activeClass and respects exact"

Untested: `loading` as the fallback for a missing `error` or `notFound`, three or
more outlet levels, routes without a component, swapping the `router` prop,
`Link` and `getRouter` without a context, an unregistered `navigate`.
