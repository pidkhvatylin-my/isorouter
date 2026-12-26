# Components, metadata and screens

## Lazy components

`lazy(loader)` takes a function that returns a promise of a module and returns a
`LazyComponent`. It marks the object with the key `Symbol.for("isorouter.lazy")` set to
`true`. `isLazy(value)` checks that key, so it works across copies of the package.

- **SCR-1** `lazy` does not call the loader. The first `load()` does.
- **SCR-2** While a load is in progress, `load()` returns the same promise. After it has
  succeeded, `resolved` holds the module's `default` export, and the loader is never
  called again.
- **SCR-3** A failed load is not remembered: the next `load()` calls the loader again. A
  loader that throws synchronously counts as a failed load.
- **SCR-4** A module without a `default` export (undefined) is a failed load, with an
  error that says so.

## Choosing a screen

A route may have a `loading`, an `error` and a `notFound` screen. They are plain
components, never lazy. A route has a screen or a component if the field is not
`undefined`. Functions in `screens.ts`:

```ts
interface Screen<C> {
  /** Layouts to keep above the screen: `chain.slice(0, keep)`. */
  keep: number;
  component: C;
}

function findScreen<C>(
  chain: readonly RouteConfig<C>[],
  at: number,
  kind: "loading" | "error",
): Screen<C> | null;

/** Loads the lazy components of the chain in parallel. */
function loadComponents(chain): Promise<{ at: number; error: unknown } | null>;

/** Components of the chain, root to leaf, without routes that have none. */
function resolveComponents<C>(chain): C[];

function buildMetadata(route, context): Partial<RouteMetadata>;
```

`findScreen`: `at` is the index of the route where work stopped. Look for the nearest
route with the wanted screen, from `at` up to the root. If it is the route at `at`
itself, its screen takes its place: `keep = at`. If it is an ancestor at index `j`, the
ancestor stays and the screen goes below it: `keep = j + 1`. If there is none, return
`null`.

`loadComponents`: wait until all loads have settled. If some failed, return the index
and error of the one nearest to the root. Otherwise return `null`.

`status` is one value for the whole router. Which level shows what is visible only in
`components`.

## show(run)

1. Let `at` be the index of the first route in the chain with a lazy component that is
   not loaded yet. If there is one:
   1. Set `run.at = at`.
   2. If `findScreen(chain, at, "loading")` finds a screen, dispatch `loading` with the
      components of the kept layouts followed by the screen, `run.match.params` and
      `run.url`. (Everything above `at` is loaded already.) If not, the previous page
      stays.
   3. Await `loadComponents(chain)`. Stop if the signal is aborted. If a load failed,
      set `run.at` to its index and throw its error.
2. `components = resolveComponents(chain)`.
3. If nothing matched the URL (`found` is false): settle with status `not-found`, the
   components followed by the `notFound` screen if there is one, `params`, empty
   metadata.
4. Otherwise build the metadata, from root to leaf. For route `i` set `run.at = i`, then
   merge `buildMetadata(route, context)` into the result; later keys replace earlier
   ones. Settle with status `idle`.

If a step throws and the signal is not aborted, do **fail**(run, error).

`buildMetadata`: call the function form with a context of exactly `params`, `url` and
`pathname`. `null` and `undefined` count as `{}`. A primitive, an array or a
promise throws a `TypeError`; other objects are accepted. To a promise,
also attach an empty rejection handler.

## fail(run, error)

1. `at = run.at`, `components = []`, `params = {}`.
2. Loop:
   1. If `findScreen(chain, at, "error")` finds nothing, leave the loop.
   2. Load the components of the kept layouts. If the run is no longer current, stop
      everything.
   3. If a load failed, set `at` to its index and repeat. (It is smaller each time.)
   4. Otherwise `components` is the kept layouts followed by the screen, and `params` is
      `run.match.params`. Leave the loop.
3. Settle with status `error`, `url` of the run, `components`, `params`, and the
   **original** error.

## Requirements

- **SCR-5** Lazy components of a chain load in parallel. `components` contains them,
  root to leaf. Routes without a component are left out.
- **SCR-6** Without a `loading` screen the previous page stays until the new one is
  ready.
- **SCR-7** With a `loading` screen, one extra snapshot is published after the guards
  passed: status `navigating`, new `url` and `params`, the kept layouts and the screen.
  It is not published if everything is loaded.
- **SCR-8** A layout that is loading itself is replaced by its own `loading` screen.
- **SCR-9** An error in a guard, a load or metadata shows the nearest `error` screen
  below its layouts; status `error`.
- **SCR-10** If a layout above the `error` screen cannot be loaded, the next level up is
  used. The snapshot keeps the original error.
- **SCR-11** For an unknown URL, the deepest layout with a `notFound` screen is shown with
  that screen; its guards run and its params are set. A real match anywhere in the tree
  always wins.
- **SCR-12** Without a fitting screen, `components` and `params` are empty for `error` and
  `not-found`, and no guard runs for `not-found`.
- **SCR-13** `onCommit` is not called for a `loading` screen.
- **SCR-14** Metadata merges shallowly from root to leaf, in the same snapshot as the
  components. It is empty for every status but `idle` (and what stays on screen while
  `navigating`).
- **SCR-15** Metadata functions get exactly `params`, `url` and `pathname`, and run only
  for a page that is shown.
- **SCR-16** Metadata that is not an object gives `error`.
- **SCR-17** A load that ends after its navigation was superseded is not published, and
  its failure is not reported.

Errors thrown while a component renders belong to the UI framework, not to the router.

## Examples

```ts
const routes = [
  {
    path: "dash",
    component: Dash,
    loading: Spinner,
    error: Oops,
    notFound: NoPage,
    children: [{ path: "stats", component: lazy(loadStats) }],
  },
];
```

| URL           | Situation                 | `components`      | `status`     |
| ------------- | ------------------------- | ----------------- | ------------ |
| `/dash/stats` | `Stats` is loading        | `[Dash, Spinner]` | `navigating` |
| `/dash/stats` | loaded                    | `[Dash, Stats]`   | `idle`       |
| `/dash/stats` | `Stats` failed to load    | `[Dash, Oops]`    | `error`      |
| `/dash/zzz`   | no such page              | `[Dash, NoPage]`  | `not-found`  |
| `/zzz`        | no such page, no layout   | `[]`              | `not-found`  |
| `/dash/stats` | the guard of `dash` threw | `[Oops]`          | `error`      |

If `Dash` itself is lazy and not loaded: `[Spinner]` while loading, `[Oops]` if it fails.
