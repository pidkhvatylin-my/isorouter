# Lifecycle

## The state machine

`machine.ts` is pure: no browser, no callbacks, no mutation.

```ts
interface State<C> {
  /** What subscribers see. */
  readonly snapshot: RouterSnapshot<C>;
  /** The last result: the page to return to when a navigation is cancelled. */
  readonly settled: RouterSnapshot<C>;
  /** False until the first result. */
  readonly loaded: boolean;
}

type StateEvent<C> =
  | { type: "start" }
  | { type: "loading"; components: C[]; params: Params; url: URL }
  | { type: "settle"; snapshot: RouterSnapshot<C> }
  | { type: "cancel" }
  | { type: "move"; url: URL };

function initialState<C>(url: URL): State<C>;
function transition<C>(state: State<C>, event: StateEvent<C>): State<C>;
```

`initialState(url)` has one snapshot used as both `snapshot` and `settled`: no
components, empty params and metadata, `url`, status `idle`, `error` undefined.
`loaded` is false.

| Event     | `snapshot`                                                                           | `settled`              | `loaded` |
| --------- | ------------------------------------------------------------------------------------ | ---------------------- | -------- |
| `start`   | same fields, status `navigating`; unchanged if already `navigating`                  | unchanged              | same     |
| `loading` | previous one with the event's `components`, `params`, `url`, and status `navigating` | unchanged              | same     |
| `settle`  | the event's snapshot                                                                 | the event's snapshot   | true     |
| `cancel`  | `settled`                                                                            | unchanged              | same     |
| `move`    | same fields, new `url`; the same object as `settled` if it was before                | same fields, new `url` | same     |

The table is the same for every status; no event is ignored or invalid.

## The router's own state

`router.ts` keeps: the state above, the set of listeners, whether it is started,
and the current **run** or `null`.

```ts
interface Run<C> {
  url: URL; // changes when a guard redirects before the commit
  readonly type: NavigationType;
  readonly controller: AbortController;
  readonly state: unknown; // history state of the event, undefined without one
  redirects: number; // how many redirects led here
  committed: boolean; // the browser already shows this URL
  match: Resolved<C>; // see below
  at: number; // index in the chain of the route being worked on
}

interface Resolved<C> extends Match<C> {
  /** The screen to append when nothing matched, see screens.md. */
  notFound: C | undefined;
  /** False if no route matched the URL. */
  found: boolean;
}
```

`match` and `at` start as an empty chain and `0`.

## Procedures

**dispatch(event)**: compute the next state and store it. If `snapshot` is a
different object than before, call every listener that is subscribed at that moment
with the router's current snapshot. If a listener throws, pass the error to
`onError` and go on with the next listener.

**begin({ url, type, state, redirects, committed })**: make a new run current. Then abort
the controller of the previous run, if any: its abort listeners may navigate too. Dispatch `start`. Return the run.

**settle(run, snapshot)**: publish a result.

1. If `run` is not the current run, stop.
2. Set the current run to `null`, then dispatch `settle`.
3. Call `onCommit(snapshot)`. If it throws: when the snapshot's status is not
   `error` and no new run has begun, dispatch `settle` with an error snapshot for
   the same URL, the thrown error, and empty components and params. In every case pass the thrown error to
   `onError`. Do not call `onCommit` again.
4. If the snapshot's status is `error`, call `onError(snapshot.error)`.

**cancel(run)**: the run ended without a result and without changing the page.

1. If `run` is not the current run, stop.
2. Set the current run to `null`.
3. If the state is `loaded` and `currentUrl()` is the same page as `settled.url`
   ([interception](./interception.md)), dispatch `cancel`.
4. Otherwise the browser is at a URL whose page was never shown, because this run
   interrupted its loading. Do **enter**(`"reload"`, `run.redirects`).

**enter(type, redirects)**: show the URL the browser is already at, without a
`navigate` event.

1. `run = begin(…)` with `currentUrl()`, `type`, `redirects`, no `state`, and
   `committed: true` from the start, because a subscriber may navigate during `begin`.
2. `outcome = await check(run)` ([guards](./guards.md)).
3. If the outcome is `block`, settle with a snapshot of status `blocked`: `url` is
   `run.url`, components, params and metadata are empty, `error` is undefined.
4. Otherwise `await finish(run, outcome)`.
5. If a step rejects because the run was aborted, ignore it.

**finish(run, outcome)**: runs after the commit.

- `redirect`: do **redirectAfterCommit** ([guards](./guards.md)).
- `error`: do **fail**(run, error) ([screens](./screens.md)).
- `pass`: do **show**(run) ([screens](./screens.md)).

After every `await`, code that works for a run must stop if the run's signal is
aborted (`signal.throwIfAborted()`). The one exception is **fail**, which also runs for
an aborted run (Stop): it stops only if the run is no longer current.

## `start` and `stop`

**start()**: if already started, or `globalThis.navigation` is missing, do nothing.
Otherwise listen for `navigate` and do **enter**(type, 0). The type is `"reload"` if
the state is `loaded`; otherwise `navigation.activation?.navigationType`, or
`"reload"` if that is missing.

**stop()**: if not started, do nothing. Otherwise remove the listener. If there is a
current run, set the current run to `null`, abort its controller and dispatch
`cancel`.

## Snapshots of results

| Status      | `url`       | `components`, `params`       | `metadata` | `error`   |
| ----------- | ----------- | ---------------------------- | ---------- | --------- |
| `idle`      | the page    | of the chain                 | merged     | undefined |
| `not-found` | the bad URL | layouts and screen, or empty | `{}`       | undefined |
| `error`     | the target  | layouts and screen, or empty | `{}`       | the error |
| `blocked`   | `run.url`   | empty                        | `{}`       | undefined |

The empty `metadata` is one shared frozen object.

## Requirements

- **LIF-1** The snapshot object changes on every publish and is the same object in
  between. Snapshots are never mutated.
- **LIF-2** `subscribe` does not call the listener at once, and returns a function
  that unsubscribes. A navigation that shows no `loading` screen notifies twice:
  `navigating`, then the result.
- **LIF-3** While `navigating`, only `status` differs from the last result, unless a
  `loading` screen is shown.
- **LIF-4** No path leaves `status` at `navigating`: every run ends in a result, in
  `cancel`, or is replaced by a newer run.
- **LIF-5** `onCommit` runs once per result, after subscribers, and never for a
  blocked, redirected, cancelled or superseded navigation. The exception is a
  block with no page to return to, whose status `blocked` is a result.
- **LIF-6** An `onCommit` that throws gives status `error`; the original error
  stays if the result already was one. `onError` gets the thrown error.
- **LIF-7** A listener that throws does not stop other listeners or change the
  result. `onError` gets the error.
- **LIF-8** A newer run aborts the older one, whose result is never published.
- **LIF-9** `start()` twice is the same as once. After `stop()`, `start()` loads the
  current URL again, guards included.
- **LIF-10** `stop()` during a navigation returns to the settled snapshot, aborts
  guards, and later navigations are left to the browser.
- **LIF-11** Without `globalThis.navigation`: `start`, `stop`, `back` and `forward`
  do nothing and `navigate` throws.
- **LIF-12** The first `start()` reports how the document was reached
  ([navigation.activation][act]).
- **LIF-13** A listener or callback may call `navigate` synchronously, also while a
  navigation or `start()` begins. The newer navigation wins, and no guard of the older one
  runs.

[act]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-navigationactivation-interface

## Examples

Statuses seen by a subscriber, in order:

- open `/a` from `/`: `navigating`, `idle`;
- open `/a`, whose guard returns `false`: `navigating`, `idle` (still `/`);
- open `/a`, and `/b` before `/a` is ready: `navigating`, `idle` (`/b`);
- press Stop while a guard runs before the commit: `navigating`, `idle` (still `/`);
- press Stop while a lazy component loads: `navigating`, `error`.
