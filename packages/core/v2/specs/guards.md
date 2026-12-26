# Guards

`beforeLoad` decides whether a navigation may continue. Guards run before the URL
changes when the browser allows it.

## check

```ts
type Outcome =
  | { type: "pass" }
  | { type: "block" }
  | { type: "redirect"; url: URL }
  | { type: "error"; error: unknown };

check(run: Run, redirect?: (url: URL) => void): Promise<Outcome>
```

1. Stop if the signal is aborted. Resolve `run.url.pathname` and store it in `run.match`:
   - `matchRoutes` found a match: use it, with `found: true`;
   - else `matchNotFound` found one: use it, with `found: false` and the `notFound`
     screen of its last route;
   - else an empty chain and empty params, with `found: false`.
2. Run the guards of the chain from root to leaf, one at a time. For route `i`, set
   `run.at = i` (also if it has no guard), call `beforeLoad` with `params` (of the whole chain), `url`,
   `pathname`, the run's `signal` and `navigationType`, and await it. Then stop if
   the signal is aborted.
   - `false`: return `block`.
   - a string: go to step 3.
   - anything else: continue with the next route.

   If all guards passed, return `pass`.

3. Redirect:
   1. `url = resolveRedirect(target, run.url)`.
   2. Add one to `run.redirects`. If it is now more than 10, throw
      `[isorouter] Too many redirects`.
   3. Without a `redirect` argument, return a `redirect` outcome with `url`.
   4. Otherwise call `redirect(url)`, set `run.url = url` and go to step 1.
      (The browser does not fire `navigate` again for this.)

If anything throws and the signal is aborted, throw the abort reason. Otherwise
return an `error` outcome with what was thrown.

`resolveRedirect(target, base)` returns `new URL(target, base)`. If the origin differs
from that of `base`, it throws an error that names the target. This also covers
`//host`, `javascript:` and `data:` strings.

## redirectAfterCommit(run, url)

Used when the browser has already changed the URL: on `start()`, for traversals and
reloads (where [`controller.redirect` throws][redirect]), and on the fallback path.

Call `navigation.navigate(url.href, …)` with `history: "replace"` and `info` set to
`new RedirectInfo(run.redirects)`, a class private to `router.ts`. Also pass `state`:
the state of the redirected navigation (`event.destination.getState()`), so both paths
keep it; for a run without an event pass none. This fires `navigate`, which begins a new
run. Do not wait for it: the handler of the redirected run fulfils. If `committed` rejects while `run` is still current, **fail**(run, the reason).

## Main path in words

- **Block**: nothing has changed yet, so the navigation is dropped. The history is as it
  was.
- **Redirect**: the same navigation goes on to the new URL and keeps its type. Opening
  `/admin` from `/`, redirected to `/login`, gives the history `/`, `/login`.
- **Redirect of a traversal or reload**: it commits, then its entry is replaced. Other
  entries stay.

## Fallback path

For browsers without `precommitHandler`, and for events with `cancelable: false`, where
[passing it throws][int]. All of it lives in `fallback.ts`:

```ts
/** True if `event.cancelable` and `NavigationPrecommitController` is a global. */
function canPrecommit(event: NavigateEvent): boolean;

interface Origin {
  key: string;
  url: string;
  state: unknown;
}

/** The current entry, read before the commit. `null` if there is none. */
function currentOrigin(): Origin | null;

/** Brings the browser back to `origin`. Resolves when it has happened. */
function restore(origin: Origin, isWanted: () => boolean): Promise<void>;

/** Handles the router's own restoring navigation. False for any other event. */
function handleRestore(event: NavigateEvent): boolean;
```

The guards run in `handler`, after the commit:

1. Before calling `intercept`, `origin = currentOrigin()`.
2. In `handler`: set `run.committed = true`, then `outcome = await check(run)`.
3. If the outcome is not `block`, `return finish(run, outcome)`.
4. If it is `block`: abort the run's own controller, so that its watcher does not take
   the restoring navigation for a Stop. Then, if there is an `origin`, await
   `restore(origin, () => run is current)` and ignore a rejection. Then **cancel**(run),
   and throw the same `AbortError` as the main path.

`restore`: if an entry with `origin.key` exists and is not the current entry, call
`navigation.traverseTo(key, { info })`. Otherwise the entry was replaced or dropped:
call `navigation.navigate(origin.url, { history: "replace", state, info })`. `info` is
an instance of a private class that holds `isWanted`. Await `committed`; attach an empty
rejection handler to `finished`.

`handleRestore`: if `event.info` is that instance, call `event.preventDefault()` when
`isWanted()` is false (a newer navigation took over), otherwise `event.intercept` with
`scroll` and `focusReset` set to `"manual"`: the page on screen never changed.

The published snapshots are the same on both paths. Differences that remain on the
fallback path: the address bar shows the target while guards run, a blocked push leaves
its entry ahead in the history, `committed` fulfils before a block, and a redirect to the
page that is already open leaves a second entry for it.

## Requirements

- **GRD-1** Guards run root to leaf, one after another, before any lazy component is
  requested and before metadata functions.
- **GRD-2** `undefined` and `true` allow.
- **GRD-3** `false` keeps the page, status, URL and history entries. On the main path no
  entry is added.
- **GRD-4** A blocked traversal keeps every entry and stays on the current one.
- **GRD-5** A block with no page to return to, on `start()`, gives status `blocked` with
  the blocked URL. The guard runs once.
- **GRD-6** If the interrupted page was still loading, a block goes back to loading it.
- **GRD-7** A string redirects, and the guards of the new target run.
- **GRD-8** Relative redirects are resolved against the URL that is being opened.
- **GRD-9** A redirect to another origin, or an invalid URL, gives `error`.
- **GRD-10** A chain of 10 redirects works; the 11th gives `error`. This holds on both
  paths and on `start()`.
- **GRD-11** A guard that throws gives `error` at the target URL.
- **GRD-12** `context.signal` is aborted when the run is superseded, stopped or
  cancelled (after a block on the main path the browser does it). What a superseded guard returns or throws has no effect.
- **GRD-13** A redirect keeps query, hash and the `state` of the original navigation.
- **GRD-14** A redirected traversal replaces its entry and keeps the others.
- **GRD-15** A redirect from `start()` replaces the current entry.
- **GRD-16** Main path only: a redirect to the page that is already open does not add an
  entry. If that page redirects further, its own entry stays.
- **GRD-17** Fallback only: a newer navigation that starts while the router restores the
  old page wins.
- **GRD-18** `context` holds `params`, `url`, `pathname`, `signal` and `navigationType`.

[redirect]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-navigationprecommitcontroller-redirect
[int]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-navigateevent-intercept

## Examples

| Page | Opened   | Guard returns      | Main path: history, page   |
| ---- | -------- | ------------------ | -------------------------- |
| `/`  | `/admin` | `false`            | `/`, page `/`              |
| `/`  | `/admin` | `"/login?next=1"`  | `/`, `/login?next=1`       |
| `/`  | `/a/b`   | `"c"`              | `/`, `/a/c`                |
| `/`  | `/admin` | `"//evil.example"` | `/`, `/admin` with `error` |
