# Test utilities architecture

## Purpose

Let unit tests drive the router without a browser. `FakeNavigation` covers only
the part of `window.navigation` that core's `Router` touches.

## Flow

1. A test stubs the global: `vi.stubGlobal("navigation", nav)`. Core, React and
   Svelte tests also stub `location`.
2. `navigate`, `back` and `forward` dispatch a `FakeNavigateEvent`.
3. If the router called `intercept()`, the fake updates its history. The handler
   runs in a microtask, and `finished` settles with it. `committed` resolves
   without waiting for the handler.
4. `dispatchNavigate` simulates navigation the browser starts itself, such as a
   link click, hash change, download or form submission. It calls the handler
   synchronously and ignores its promise. It returns the event, so a test can
   assert on `intercepted`.

## Invariants

- `back` and `forward` at the end of the history reject both promises with
  `InvalidStateError`, and neither surfaces as an unhandled rejection.
- `url` (current entry) and `intercepted` exist only on the fake. Product code
  must not use them.

## Edge cases

Differences from the real API. Cover these with e2e tests:

- The fake never aborts the event `signal`. A test can pass its own `signal` to
  `dispatchNavigate` and abort that; otherwise supersession is exercised only
  through the router's own `AbortController`.
- `location` does not change after a navigation.
- A navigation that is not intercepted leaves history alone and resolves. No
  document load happens.
- `navigate` ignores `state` and `info`, and the `scroll` option of `intercept`
  has no effect.
- `dispatchNavigate` pushes an entry when intercepted, whatever its
  `navigationType`.
- `currentEntry`, `entries()`, `transition`, `reload`, `traverseTo` and the
  success and error events do not exist.
- Promises resolve to `undefined` instead of a history entry.

## Tests

Untested directly. The router, component and hook tests of the four public
packages exercise it.
