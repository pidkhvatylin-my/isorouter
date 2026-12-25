# Guards

Source: the `beforeLoad` loop in `#commit`, `src/router.ts`. Types: `BeforeLoad`
and `GuardContext` in `src/types.ts`.

## Purpose

Let a route allow, block or redirect a navigation before anything renders.

## Flow

Guards of the matched chain run one after another, root to leaf. The result
decides:

- `undefined` or `true`: continue with the next guard.
- `false`: block. See Blocking below.
- a string: redirect, as a replace navigation.
- a thrown error: status `error`, and `onError` is called.

## Blocking

By the time a guard returns `false`, the browser has already committed the
blocked URL. `#restore` undoes that:

1. `#origin` holds the history entry (key, URL, state) and the status of the page
   on screen. `#publish` records it, and `#onNavigate` refreshes it when a
   navigation starts from a settled page, because hash changes and
   `updateCurrentEntry` bypass the router.
2. If that entry still exists and is not the current one, the router calls
   `traverseTo` with its key. Otherwise a replace or reload reused the entry, or
   a push dropped it, and the router replaces the current entry with the old URL
   and state.
3. The restoring navigation carries an `info` object from `#restores`.
   `#onNavigate` hands it to `#onRestore`, which only puts the status back: no
   guards, no `onCommit`.

On the first load there is no `#origin`. If another navigation was blocked while
the first page was loading, the router returns to `#firstLoad` and loads it. If
the first load itself is blocked, also through a redirect, the status becomes
`blocked` and the URL stays.

A newer navigation can commit before the restoring traversal lands. `#onRestore`
then finds no pending restore and goes back to the newer entry, running that
navigation again if it was still loading.

## Invariants

- All guards finish before any lazy component starts loading, so a blocked
  navigation downloads nothing.
- After each guard the router checks for abort, so a superseded guard cannot
  block, redirect or report an error.
- `ctx.signal` aborts when a newer navigation starts, on `stop()`, and when the
  browser aborts the navigation.
- Redirects must be same-origin. A string that resolves to another origin gives
  status `error` and calls `onError`; the caller of `navigate` sees no exception. This also covers
  `//host` and `javascript:` strings.

## Edge cases

- After a blocked push, the blocked URL remains as the forward entry.
- `navigate(...).finished` rejects with an `AbortError` after a block, because
  the blocked handler stays pending until the restore takes over.
- A navigation that overtakes the restore can run its guards twice, and its
  `finished` can reject although the page opens.
- If the app cancels the restoring navigation, the status settles but the URL
  stays on the blocked page.
- Under the polyfill the address bar can keep a wrong URL after a blocked
  traversal, or when a navigation overtakes the restore.
- There is no limit on redirect chains. Two guards that redirect to each other
  never settle.

## Known issues

- **Relative redirects use two bases.** The origin check resolves the string
  against the snapshot's URL, but the platform resolves it against the URL
  being navigated to. A guard on `/deep/rel` that returns `"ok"` lands on
  `/deep/ok`. Return absolute paths. Reproduced with `FakeNavigation`.

## Tests

`test/unit/router.test.ts`:

- "runs guards root -> leaf across a nested chain"
- "blocks navigation and restores the previous URL when beforeLoad returns false"
- "publishes status 'blocked' when the first load is blocked, running the guard once"
- "keeps every entry when going back is blocked"
- "puts the URL and state back when a replace is blocked"
- "returns to an entry created by a hash navigation"
- "does not loop when the current page would now be blocked too"
- "returns to the first page when it was still loading"
- "blocks the first load after a restart instead of keeping the old page"
- "ends on the newer page when it is still loading"
- "redirects (replace) when beforeLoad returns a path"
- "rejects a cross-origin redirect from a guard instead of navigating away"
- "sets status to 'error' and calls onError when a guard throws"
- "swallows an error from a guard that throws after being superseded"

`e2e/tests/guards.spec.ts`:

- "a superseded navigation's guard is aborted before its side effect runs"
- "going back to a blocked page keeps every entry"
- "a navigation that overtakes the restore wins"
- "a page stays when a reload or a link to itself is blocked"

Untested: everything under Known issues, redirect chains.
