# Core architecture

## Purpose

Turn Navigation API events into immutable snapshots that any framework can
render. Core knows nothing about frameworks and never touches the DOM.

## Flow

1. `createCoreRouter(routes, options)` builds a `Router` with an `idle` snapshot.
2. `start()` listens for `navigate` events and commits the current URL.
3. Each intercepted navigation runs `#commit`: match, guards, lazy components,
   metadata, publish.
4. `#emit` replaces the snapshot and notifies subscribers. Adapters read it
   through `subscribe` and `getSnapshot`.

Feature files:

- [matching](./architecture/matching.md): ranking, params, splats, layouts
- [navigation](./architecture/navigation.md): store, lifecycle, interception,
  commit, active links
- [guards](./architecture/guards.md): `beforeLoad`, blocking, redirects
- [lazy](./architecture/lazy.md): code splitting and caching
- [metadata](./architecture/metadata.md): merging and typing
- [types](./architecture/types.md): typed paths, and where they differ from
  runtime

## Invariants

- The snapshot reference changes on every `#emit` and never otherwise. React's
  `useSyncExternalStore` compares with `Object.is`, so a core that mutated its
  state in place would never re-render. This is why one core serves all three
  frameworks.
- At most one commit is live. A new one aborts the previous one.
- Core has no DOM side effects. Apps apply `snapshot.metadata` themselves,
  usually in `onCommit`.
- Core has no runtime dependencies.

## Edge cases

- Without `globalThis.navigation`, `start`, `back` and `forward` do nothing and
  `navigate` throws. Load a polyfill before calling `start`.
- Without `location`, the initial URL is `http://localhost/`.

## Tests

`test/unit/router.test.ts`:

- "does not start or commit when the Navigation API is unavailable"
- "falls back to a safe default URL when location is unavailable"
- "navigate() throws"
- "back() and forward() are no-ops"
