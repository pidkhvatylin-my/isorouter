# Interception

How the router reacts to the browser's `navigate` event.

## Helpers in `navigation.ts`

```ts
/** `navigation.currentEntry.url`, else `location.href`, else "http://localhost/". */
function currentUrl(): string;

/** Same URL apart from the hash. */
function isSamePage(a: URL, b: URL): boolean;

function isOwned(event: NavigateEvent): boolean;

/** See guards.md. */
function resolveRedirect(target: string, base: URL): URL;
```

`isOwned(event)` is true if all of these hold:

- `event.canIntercept` ([cross-origin URLs and foreign documents fail this][fire]);
- not `event.defaultPrevented` (another listener cancelled it, so `intercept` would
  throw);
- `event.downloadRequest` is null or undefined (a polyfill may leave it out). The
  empty string is a download too;
- `event.formData` is null or undefined. It is set only for POST forms.

## The `navigate` listener

Synchronously, in this order:

1. If the event is a restore ([guards](./guards.md), fallback), handle it there and
   stop.
2. If the event is not owned: if the current run's signal is aborted, **cancel**
   that run. Then stop. (The browser aborts a pending navigation as soon as any
   other one starts, even a download that leaves the page where it is.)
3. **Same page.** If all of these hold, do not intercept:
   - there is no current run with `committed` true;
   - the state is `loaded`;
   - `event.destination.sameDocument` is true;
   - the destination is the same page as `settled.url`.

   Add a `currententrychange` listener to `navigation`, once, with
   `{ signal: event.signal }`, that dispatches `move` with `currentUrl()`. Stop.

4. `run = begin(…)` with the destination URL, `event.navigationType`,
   `event.destination.getState()`, `committed: false`, and as `redirects` the count carried
   by a redirect's `info`, else `0`.
5. **Watch** `event.signal`, below.
6. If the run's signal is aborted, stop: during `begin` a subscriber navigated or stopped
   the router, and `intercept` would throw.
7. Call `event.intercept` with the `scroll` option of the router (default
   `"after-transition"`) and the handlers of the main path or the fallback path.
   Use the main path if `canPrecommit(event)`.

## Main path

- `precommitHandler(controller)`:
  1. `outcome = await check(run, redirect)`. Pass `redirect` only if the navigation
     type is `push` or `replace`. It calls `controller.redirect(url.href, …)` with only
     `history: "replace"` if `url.href` equals `currentUrl()`, else the navigation type.
     (Not `"auto"`: it would keep the `"replace"` of an earlier redirect in the chain.)
  2. If the outcome is `block`: **cancel**(run), then throw a
     `DOMException` named `AbortError`. The browser drops the navigation: no URL
     change, no history entry.
- `handler()`: set `run.committed = true`, then `return finish(run, outcome)`.

An `error` outcome does not reject the precommit handler: the URL changes and the
error page is shown at the new URL, so a reload tries again.

## Watching for an abort

The browser aborts `event.signal` when the user presses Stop, when another listener
cancels the event, or when another navigation starts. The reason does not say which.
A newer `navigate` event comes later than the abort, after a microtask checkpoint
but in the same task. So on abort:

1. Abort the run's controller with the same reason, at once.
2. In a `setTimeout` with no delay: if the run is still current, nothing replaced it.
   If it is `committed`, **fail**(run, reason). Otherwise **cancel**(run).

If `event.signal` is aborted already, do both steps without waiting for the event, which
will not come.

Stop watching when the run's own controller is aborted (`{ signal }` option of
`addEventListener`).

## Leaving the handler pending

The handler's promise is what the browser uses for its loading indicator, for
scroll and focus, and for `finished`. It must settle when the page is ready. It
fulfils for every published result, also `error` and `not-found`, so that scroll and
focus are handled. It rejects only for a blocked or aborted run.

## Imperative navigation

- **navigate(to, options)**: throw if there is no `globalThis.navigation`.
  Otherwise call `navigation.navigate(to, { history, state })` with `history`
  `"replace"` if `options.replace`, else `"auto"`. Return the result. Attach empty
  rejection handlers to `committed` and `finished`, so that a blocked navigation is
  not reported as an unhandled rejection. The caller still gets the original
  promises.
- **back()**, **forward()**: call the method of `navigation`, with the same handlers.
- **isActive(href, { exact })**: resolve `href` against `snapshot.url`. Compare only
  the pathnames, with `segmentsOf` ([matching](./matching.md)), so decoded. True if they are
  equal; or, without `exact`, if the segments of `href` are the first segments of the
  current URL. The path `/` has no segments and is always exact.

## Requirements

- **INT-1** Owned navigations are intercepted: links, `navigate`, `history.pushState`
  to another page, GET forms, reloads, traversals.
- **INT-2** Not owned: cross-origin, downloads, POST forms, events already
  cancelled.
- **INT-3** Hash changes and same-page `history.pushState` or `replaceState` are left to
  the browser: no guards, no `navigating`. `snapshot.url` follows the URL, once it
  has changed.
- **INT-4** A hash change while the new page is loading does not lose the page: it is
  loaded for the new URL.
- **INT-5** Before the commit, the address bar and `navigation.currentEntry` keep the
  old page while guards run.
- **INT-6** Stop before the commit returns to the previous page and status.
- **INT-7** Stop after the commit gives `error` with the abort reason, at the new URL.
- **INT-8** A navigation that another listener cancels leaves the page and status as
  they were.
- **INT-9** A download, or a page load that never arrives, does not lose a page that is
  still loading: it is entered again.
- **INT-10** Opening the current URL again, as a link or with `navigate`, runs guards
  and publishes a new result, in the same history entry. So does a reload.
- **INT-11** A blocked or aborted `navigate` never causes an unhandled rejection.
- **INT-12** `navigate` passes `state` and `replace` on. `back` and `forward` at the end
  of the history do nothing.
- **INT-13** `isActive` works on whole segments, ignores query, hash, slashes at
  the end and percent-encoding, and treats `/` as exact.
- **INT-14** `finished` fulfils when the result has been published.
- **INT-15** The `scroll` option is passed to `intercept`.

Sources: [firing the event][fire], [intercept][int],
[aborting a navigation][abort].

[fire]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#navigate-event-firing
[int]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-navigateevent-intercept
[abort]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#abort-the-ongoing-navigation
