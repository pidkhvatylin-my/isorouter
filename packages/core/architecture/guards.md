# Guards

Source: the `beforeLoad` loop in `#commit`, `src/router.ts`. Types: `BeforeLoad`
and `GuardContext` in `src/types.ts`.

## Purpose

Let a route allow, block or redirect a navigation before anything renders.

## Flow

Guards of the matched chain run one after another, root to leaf. The result
decides:

- `undefined` or `true`: continue with the next guard.
- `false`: block. The router navigates back to the current snapshot's URL with a
  replace.
- a string: redirect, as a replace navigation.
- a thrown error: status `error`, and `onError` is called.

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

- After a block, the restored route commits again: its guards re-run and
  `onCommit` is called for it.
- There is no limit on redirect chains. Two guards that redirect to each other
  never settle.

## Known issues

- **Blocking the first load loops.** On the first commit the snapshot's URL is
  the blocked URL itself, so returning `false` restores it, runs the guard again
  and never ends. Redirect to a public route instead.
- **Relative redirects use two bases.** The origin check resolves the string
  against the snapshot's URL, but the platform resolves it against the URL
  being navigated to. A guard on `/deep/rel` that returns `"ok"` lands on
  `/deep/ok`. Return absolute paths. Reproduced with `FakeNavigation`.

## Tests

`test/unit/router.test.ts`:

- "runs guards root -> leaf across a nested chain"
- "blocks navigation and restores the previous URL when beforeLoad returns false"
- "redirects (replace) when beforeLoad returns a path"
- "rejects a cross-origin redirect from a guard instead of navigating away"
- "sets status to 'error' and calls onError when a guard throws"
- "swallows an error from a guard that throws after being superseded"

`e2e/tests/guards.spec.ts`:

- "a superseded navigation's guard is aborted before its side effect runs"

Untested: everything under Known issues, redirect chains, guards re-running after
a block.
