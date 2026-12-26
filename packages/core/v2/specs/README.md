# Core router specs

These files describe a client-side router built on the browser Navigation API.
They are complete on purpose: a reader who has only this folder can write the
code, and the shared test suite will pass on it. Nothing here refers to an
existing implementation.

## Reading order

1. [types](./types.md): the public API and every signature.
2. [matching](./matching.md): URL to route chain.
3. [lifecycle](./lifecycle.md): the state machine, runs and publishing.
4. [interception](./interception.md): which navigations the router owns and how
   it talks to the browser.
5. [guards](./guards.md): `beforeLoad`, blocking, redirects, the fallback path.
6. [screens](./screens.md): lazy components, metadata, and the `loading`,
   `error` and `notFound` screens.

Sources: the [HTML Standard, Navigation API][html] (multipage edition; the
developer edition omits the algorithms) and [MDN][mdn]. A requirement that
follows from the standard links to the section it comes from.

[html]: https://html.spec.whatwg.org/multipage/nav-history-apis.html#navigation-api
[mdn]: https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API

## Glossary

- **Chain**: the matched routes from root to leaf.
- **Commit**: the moment the browser changes the URL and the history entry.
- **Precommit phase**: after the `navigate` event, before the commit. The address
  bar still shows the old page.
- **Settled snapshot**: the last published result. It is the page on screen.
- **Run**: one attempt to show one URL. At most one run is current.
- **Owned navigation**: a navigation the router intercepts.
- **Screen**: a component from a route's `loading`, `error` or `notFound` field.
- **Layout**: a route with `children`. A **pathless layout** has no `path` and is
  not an index route.

## File map

All source files are in one flat folder. Relative imports have no extension.

| File            | Responsibility                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `types.ts`      | Public types only. No runtime code.                                                                           |
| `lazy.ts`       | `lazy` and `isLazy`.                                                                                          |
| `matcher.ts`    | `validateRoutes`, `matchRoutes`, `matchNotFound`, `segmentsOf`. No browser.                                   |
| `machine.ts`    | `initialState` and `transition`. Pure, no browser.                                                            |
| `screens.ts`    | `findScreen`, `loadComponents`, `resolveComponents`, `buildMetadata`.                                         |
| `navigation.ts` | Small helpers over the Navigation API: `currentUrl`, `isSamePage`, `isOwned`, `resolveRedirect`.              |
| `fallback.ts`   | Everything that exists only because `precommitHandler` may be unavailable. Can be deleted as a whole one day. |
| `router.ts`     | The `Router` class and `createCoreRouter`. The only stateful file.                                            |
| `index.ts`      | Public exports, listed in [types](./types.md).                                                                |

## Code rules

- Simplest code that meets the requirements. No abstraction for later use, no
  layers, no design patterns beyond the one state machine.
- TypeScript, strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, ES
  modules, target ES2022. No runtime dependencies.
- Named exports only. Private class state uses `#private` fields.
- Every error the router creates has a message that starts with `[isorouter]`. Errors
  of the platform, such as an invalid URL, are passed on as they are.
- Published snapshots are never mutated.
- The router never touches the DOM and never writes to `document`.
- Reach the browser API through `globalThis.navigation`, read at call time, so a
  polyfill can be installed late.

## Non-goals

Do not add these, even if another router has them:

- data fetching, loaders, actions, caches;
- a History API or hash-routing fallback;
- server rendering or hydration;
- parsing or validating search parameters;
- optional params, regular expressions or partial params (`file-:id`) in paths;
- case-insensitive matching;
- a base path, and guards that run when leaving a page.

## Requirements and tests

Each requirement has an ID such as `GRD-3`. A test that covers it starts its title
with that ID. A requirement without a test says **not covered** and why.
