# Navigation and commit

Source: the `Router` class in `src/router.ts`.

## Purpose

Decide which navigations the router owns, run them, and publish the result.

## Flow

1. `#onNavigate` hands the router's own restoring navigations to `#onRestore`: see
   [guards](./guards.md). It leaves a navigation to the browser if `shouldNotIntercept`
   returns true (it cannot be intercepted, or is a hash change, download or POST
   form) or if the destination is cross-origin.
2. Otherwise it calls `intercept`, with `#commit` as the handler and the
   `scroll` option, which defaults to `"after-transition"`.
3. `#commit` aborts the previous commit and emits `status: "navigating"`.
4. It matches the URL. No match finishes with `not-found`.
5. It runs guards, loads components and builds metadata, checking for abort after
   each await.
6. It finishes with `idle` and the new state. `#finish` publishes a result, then
   calls `onCommit` once.

## Outcomes

- **Success**: status `idle`, `onCommit` called.
- **Not found**: status `not-found` with the new URL; components, params and
  metadata are empty. No guards run. `onCommit` is called.
- **Error**: status `error` with the destination URL; components, params and
  metadata are empty. `onCommit` is called, then `onError`.
- **Blocked**: the router returns to the entry of the page on screen and restores
  its status. Nothing is committed again and no callback runs. On the first load
  the status is `blocked` with the blocked URL; components, params and metadata
  are empty, and `onCommit` is called.
- **Redirected**: no result is published for the original target. The redirecting
  navigation is a full commit of its own, with guards and `onCommit`.
- **Aborted**: no result is published and no callback runs.

## Invariants

- While navigating, only `status` changes. Components, params, URL, metadata and
  even a previous `error` stay until the next result.
- A successful commit therefore notifies subscribers twice.
- `subscribe` does not call the listener immediately.
- The commit made by `start()` always has `navigationType` `"reload"`.

## Edge cases

- **`stop()`** aborts the running commit and can leave `status` at `navigating`.
  Calling `start()` again commits the current URL again, guards included, and
  treats it as a first load: a block then gives `blocked`.
- **Hash changes** are not intercepted, so `snapshot.url.hash` can be stale.
- **`onCommit` that throws** turns the result into `error` and calls `onError`.
  `onCommit` is not called again for that error. If the result already was an
  error, the original one stays in the snapshot.
- **A subscriber that throws** on the final emit also gives `error`.
- **`isActive(href)`** compares pathnames only: origin, query and hash are
  ignored. It matches by prefix on segment boundaries, except `/`, which is
  always exact. `{ exact: true }` turns prefix matching off.
- **Link clicks under the polyfill** are full page loads: it reports
  `downloadRequest: ""` instead of `null`.

## Known issues

- **Stuck `navigating`.** If the event's own `signal` aborts and no other commit
  follows, `status` stays `navigating`. Reproduced with a fake event, not yet in
  a real browser.

## Tests

`test/unit/router.test.ts`:

- "notifies subscribers on each commit until unsubscribed"
- "start() is idempotent"
- "stop() removes the listener and aborts an in-flight commit"
- "ignores hash-only navigations"
- "ignores navigations carrying a download request"
- "ignores POST form submissions"
- "ignores cross-origin destinations"
- "a superseding navigation wins over a slower in-flight one"
- "is called once for a redirect, with the target page"
- "reports its own error and is not called again for it"
- "keeps the original error on screen when it throws for an error page"
- "can navigate away from a not-found page"
- "treats '/' as exact-only"

Untested: state kept while navigating, a throwing subscriber,
abort through the event signal.
