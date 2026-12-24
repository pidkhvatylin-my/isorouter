# Lazy components

Source: `src/lazy.ts`, and `#resolve` in `src/router.ts`.

## Purpose

Load a route's component on first use and keep it.

## Flow

1. `lazy(() => import("./Page"))` returns a marker object with `load`. Nothing is
   imported yet.
2. After all guards pass, `#resolve` loads every lazy component of the matched
   chain in parallel.
3. The module's `default` export is stored in `resolved` on that same object and
   reused by later commits.

## Invariants

- `status` stays `navigating` until the whole chain has loaded.
- `isLazy` checks a `Symbol.for` key, so it also works across duplicate copies of
  the package.
- The component must be the module's `default` export.

## Edge cases

- **Concurrent matches.** The promise in flight is not shared. If a second
  navigation matches the route before the first load ends, `load` runs twice.
  "Loaded once" is true only after a load has finished.
- **Failed load.** The commit ends in `error`. The failure is not cached, so the
  next navigation calls `load` again.
- **Superseded load.** The import is not cancelled; its result is not published.

## Tests

`test/unit/lazy.test.ts`:

- "wraps a loader without invoking it eagerly"
- "identifies values created by lazy()"

`test/unit/router.test.ts`:

- "resolves a lazy component once and caches it across navigations"
- "a superseding navigation wins over a slower lazy component load"

`e2e/tests/lazy.spec.ts`:

- "resolves a lazy component on first navigation and caches it across revisits"

Untested: concurrent loads, a failed load and its retry.
