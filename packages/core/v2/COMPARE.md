# Comparing v2 with `src/`

`v2/` was written from the HTML Standard, MDN, Web Platform Tests and the test
suites of other routers. The code, tests and test double of the published package
were not read, only its README, `ARCHITECTURE.md` and `architecture/`. So where the
two disagree, neither is right by default: check the requirement.

Nothing here is published. `v2/` is outside the npm build and outside
`npm run check`, `npm test` and CI.

## Run it

From `packages/core`:

```sh
../../node_modules/.bin/tsc -p v2                          # types
../../node_modules/.bin/tsc -p v2/test/types               # type tests
../../node_modules/.bin/eslint v2                          # lint
../../node_modules/.bin/vitest run -c v2/vitest.config.ts  # unit, both paths
../../node_modules/.bin/playwright test -c v2/playwright.config.ts # Chromium
```

Use these paths and not `npx`, which starts in `packages/core` and picks up the
config of the published package.

To judge other code by the same scenarios, point `ROUTER_SRC` at a folder with an
`index.ts` that exports `createCoreRouter` and `lazy`:

```sh
ROUTER_SRC="$PWD/src" ../../node_modules/.bin/vitest run -c v2/vitest.config.ts \
  test/scenarios.test.ts --testTimeout 700 -t "^.?main.? path(?!.*GRD-10)"
```

Use `fallback` in place of `main` for the other path. Leave out GRD-10 for the published
code: without a limit on redirects the scenario never ends, and no test timeout can
interrupt it. First run, 2026-12-26, on `src/` of commit f1b9475:

| Path     | Passed | Failed |
| -------- | ------ | ------ |
| main     | 51     | 40     |
| fallback | 50     | 36     |

A failure is not always a bug. Many come from the deliberate differences below, from
screens that `src/` does not have, or from a scenario that checks several things at once.
Going through them is the job of the next session.

The scenarios use only the public API, and run on a fake navigation and in Chromium.
`test/unit/` also covers internals that `src/` does not have.

If the browser tests hang for about two minutes before they start (seen on WSL, where a
connection to a closed local port times out instead of being refused), start the
server first: `../../node_modules/.bin/vite --config v2/e2e/vite.config.ts --port 5274`.

## Where the scenarios come from

Rewritten in our own words; no code was copied. The source is noted beside a test when
one suite inspired it directly.

| Source                                                                  | Used for                                           |
| ----------------------------------------------------------------------- | -------------------------------------------------- |
| Web Platform Tests, `navigation-api/`                                   | precommit, abort order, same URL, downloads, fake  |
| Angular Router, `with_platform_navigation.spec.ts`, `navigation_errors` | cancelling, redirect of a traversal, reload        |
| TanStack Router, `router-core`                                          | nested `notFound`, failed chunks, unsafe redirects |
| React Router                                                            | ranking, layouts, index routes, splats, decoding   |
| Vue Router                                                              | ranking, guards, first navigation, lazy loading    |
| preact-iso, `router-navigation-api.test.js`                             | hash links, downloads, trailing slashes            |
| wouter, path-to-regexp                                                  | normalisation, duplicate names, hostile input      |

`@clevercloud/aiguillage` keeps its tests in a private repository, so only its README
and types were used. Tests that fall under the non-goals were left out.

## Deliberate differences

Compared with the documented behaviour of the published package.

| Topic                      | Published                                         | v2                                                            | Requirement  |
| -------------------------- | ------------------------------------------------- | ------------------------------------------------------------- | ------------ |
| When guards run            | after the URL change                              | before it, with `precommitHandler`                            | INT-5        |
| Block                      | goes back; the blocked URL stays ahead in history | the navigation never commits                                  | GRD-3        |
| Redirect of a push         | commit, then replace                              | same navigation goes on to the new URL                        | GRD-7        |
| History state              | not described                                     | kept across a redirect                                        | GRD-13       |
| Relative redirect          | two different bases                               | the URL being opened                                          | GRD-8        |
| Redirect chain             | no limit                                          | 10                                                            | GRD-10       |
| Hash changes               | `snapshot.url` can be stale                       | `snapshot.url` follows                                        | INT-3        |
| Same-page `replaceState`   | not described                                     | left to the browser, no guards                                | INT-3        |
| Stop, aborted event        | can stay `navigating`                             | previous page before the commit, `error` after it             | INT-6, INT-7 |
| Download while loading     | not described                                     | the page goes on loading                                      | INT-9        |
| `stop()` while loading     | can stay `navigating`                             | returns to the last page                                      | LIF-10       |
| First `navigationType`     | always `reload`                                   | from `navigation.activation`                                  | LIF-12       |
| Listener that throws       | result becomes `error`                            | reported to `onError`, result stays                           | LIF-7        |
| Concurrent lazy load       | runs twice                                        | shared                                                        | SCR-2        |
| Screens                    | one per status for the whole app                  | `loading`, `error`, `notFound` on any route                   | SCR-7 to 12  |
| Guards on `not-found`      | never run                                         | run for the layouts that are shown                            | SCR-11       |
| Pathless layouts           | tie with `/`, rank below `:id`                    | transparent                                                   | MAT-5        |
| `a/*/b`, `*` with children | matches, ignores `b`                              | throws when the router is created                             | MAT-8        |
| `Href`                     | drops children of pathless layouts                | includes them, layouts' own paths, and `/files` for `files/*` | TYP-2 to 4   |
| Unregistered router        | `navigate` accepts nothing                        | accepts any string                                            | TYP-5        |

## Where other routers disagree with our documentation

The documentation won in each case.

- React Router ranks whole branches, so `a > b` beats `a/:x` for `/a/b`. Our
  README ranks siblings by their own path, so `a/:x` wins.
- React Router tries the children of two siblings with the same path as one set. Here the
  first sibling with a match wins.
- Vue Router and Angular skip guards when the page does not change. Here opening the current
  URL runs them again, except for a change of the hash.
- Vue Router aborts the navigation when a lazy component fails to load. Here the URL
  changes and the error is shown there, so a reload tries again.

## Needed in the adapters

They look at `status` first and render the app-wide screen for `error` and `not-found`. With
nested screens they must render `components[0]` when there is one, whatever the status, and
fall back to the app-wide screens only when `components` is empty. Without that change the new
fields have no effect in React, Vue and Svelte.

## Can the code be rebuilt from the specs?

Two fresh agents each got only a copy of `specs/` and a `tsconfig.json`, and wrote all nine
files. Neither saw this code, the tests or the other result.

| Run | Specs       | Vitest at that time | Type tests | Chromium, three engines |
| --- | ----------- | ------------------- | ---------- | ----------------------- |
| 1   | first draft | 225 of 225          | pass       | not run                 |
| 2   | after fixes | 232 of 232          | pass       | 271 pass, 14 skipped    |

The report of run 1 showed four mistakes that the specs and this code shared: a listener that
navigates during `begin`, a redirect through the open page, `isActive` with encoded text, and
children of an index route in `Href`. Tests were added first, then code and specs were fixed. The
code of run 1 fails two of those scenarios, as it followed the old text. Run 2 found one more,
the order of the abort in `begin`; its code also passes the tests as they are now (234).

The limit was four runs, stopping after two successes in a row. Two successes are a good sign and
not a proof. A small change of the specs came after run 2 and has not been tried on a new agent.

The tests were checked too: 20 deliberate breakages of the code, one at a time. Four survived at
first. Scenarios for them were added, and now all 20 are noticed.

## Size

Minified, then gzipped, with the repository's rolldown:

| Build                               | Minified | Gzipped |
| ----------------------------------- | -------- | ------- |
| local `dist/` of the published code | 6.0 KB   | 2.4 KB  |
| v2                                  | 10.5 KB  | 4.0 KB  |
| v2 with an empty `fallback.ts`      | 9.9 KB   | 3.7 KB  |

## Known limits

- The polyfill (`@virtualstate/navigation` 1.0.1-alpha.212) fails some scenarios because it
  differs from browsers. They are listed in `POLYFILL_GAPS` in
  `e2e/scenarios.spec.ts`, and each one is asserted to fail. Most visible: links reload the
  page, and after a block the guards of the old page run again.
- If a download starts while the fallback path restores the old page after a block, the
  guard of the blocked page can run a second time.
- Only Chromium was tested. The fallback project removes `NavigationPrecommitController` from
  Chromium to imitate Safari 26.2 to 27.2; it is not Safari.
- A page load that never arrives (a 204 answer) is covered through a download, which looks the
  same to the router.

## Open questions

1. `navigate("/typo")` compiles if the routes contain a root `*`, because `*` accepts every path.
   Should a root splat be left out of `Href`?
2. `fail` waits for layouts that are not loaded yet before it shows an `error` screen. Until
   then the status is `navigating`. Is that better than the next screen up at once?

## Review of both versions

Done on 2026-12-26, on commit 683aa0d. Each suite was also run on the code of the other
version, in a scratch copy.

| Run                                                       | Passed | Failed |
| --------------------------------------------------------- | ------ | ------ |
| v2 scenarios on v2, Chromium, main                        | 95     | 0      |
| v2 scenarios on v2, Chromium, fallback                    | 90     | 0      |
| v2 scenarios on `src/`, Chromium, main, without GRD-10    | 48     | 44     |
| Unit tests of `src/` on v2, with an extended fake         | 177    | 25     |
| `guards.spec.ts` of `src/` on v2, Chromium, fallback      | 15     | 2      |
| `guards.spec.ts` of `src/` on `src/`, same browser set-up | 17     | 0      |
| Unit tests of the React, Vue and Svelte adapters on v2    | 65     | 0      |

The fake of `src/` has no `destination.getState`, so it was added for that run. As above, a
failure is not always a bug: some of the 25 come from other error texts, from `undefined`
instead of `null`, and from tests that change `location` but not `navigation.currentEntry`.

### Bugs in `src/` that v2 does not have

- `status` stays `navigating` for ever after a hash change, a download or Stop while a page
  loads, and after a subscriber that throws (INT-4, INT-6, INT-7, INT-9, LIF-7).
- A pathless layout spoils the choice of a route (MAT-5). `/about` inside it loses to a
  sibling `:id` declared earlier, and an earlier layout without a match hides `/`.
- `Href` leaves out the children of pathless layouts, so `navigate("/login")` is a type error.
- Redirect chains have no limit (GRD-10).
- A redirect loses the history state (GRD-13), a lazy component can load twice (SCR-2), and
  `back()` or `forward()` at the end of the history gives an unhandled rejection (INT-12).

### Problems in v2

- **Fallback: a slow navigation right after a block ends in an error.** The page shows
  `AbortError` instead of the new page. Test of `src/`: "a slow navigation that overtakes the
  restore wins". Likely cause, not confirmed: `handleRestore` relies on `preventDefault()`,
  and a traversal cannot always be cancelled.
- **Fallback: a block after an unfinished replace** returns to the URL of that replace, not to
  the page on screen. Test of `src/`: "a block after an unfinished replace restores the URL".
  To decide: a bug, or right by INT-9.
- The `loading` snapshot has the new `url` with the `metadata` of the old page.
- `buildMetadata` rejects only `instanceof Promise`; `src/` rejects every thenable.
- `component: null` ends up in `components`; `src/` leaves it out.
- The public API is smaller: no `matchRoutes`, `RouteMatch`, `RouteTemplate`, `Unsubscribe`,
  `ScrollMode`, `NavigationKind` or `router.routes`. `AnyRouter` is not generic, so the Vue
  adapter does not compile.
- `error` is `undefined` instead of `null` when there is none.

### To mention in a migration guide

- With `precommitHandler`, `location.href` inside a guard is still the old URL. Use `ctx.url`.
- Two tests of `src/` expect the blocked URL to stay in history. On the main path it does not,
  which is better, so the tests should change.

### Proposal, not decided

Take the engine of v2 and keep the public API, metadata checks and tests of `src/`. Fix the
fallback first. Dropping the polyfill, with a mode for browsers without the Navigation API, is
a separate idea.
