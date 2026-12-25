# @isorouter/core

The framework-agnostic router. Start with [ARCHITECTURE.md](./ARCHITECTURE.md),
then read the feature file you need in `architecture/`.

## Map

- `src/index.ts`: public exports. Anything not listed there is internal.
- `src/router.ts`: the `Router` class (store, lifecycle, interception, commit)
  and `createCoreRouter`.
- `src/matcher.ts`: `matchRoutes` and ranking.
- `src/lazy.ts`: `lazy` and `isLazy`.
- `src/types.ts`: the public contract and the compile-time path types.
- `test/unit/`: `router.test.ts`, `lazy.test.ts` and `matcher/`.
- `test/types/`: type tests with their own `tsconfig.json`, because they augment
  `RouteMetadata`. `check` compiles them.
- `e2e/`: fixture app and Playwright specs, on port 5273.

## Commands

```sh
npm run build -w @isorouter/core
npm run check -w @isorouter/core
npm run test -w @isorouter/core
npm run test:e2e:native -w @isorouter/core
npm run test:e2e:polyfill -w @isorouter/core
```

## Pitfalls

- The path types have no tests in core. Check changes to them with the adapters'
  `test/types/register.test-d.ts` and a temporary probe.
- Several known defects are documented under "Known issues" in `architecture/`.
  Read them before you explain or rely on edge-case behaviour.
