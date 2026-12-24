# @isorouter/test-utils

Private package, never published. It holds the `FakeNavigation` test double that
the router, component and hook tests use. What it simulates and what it does not:
[ARCHITECTURE.md](./ARCHITECTURE.md).

## Map

- `src/fake-navigation.ts`: `FakeNavigation` and `FakeNavigateEvent`.
- `src/index.ts`: exports both. The package exposes its TypeScript source, so it
  needs no build.

## Commands

```sh
npm run check -w @isorouter/test-utils   # the only gate; there are no tests here
```

After a change, run the unit tests of all four public packages.

## Pitfalls

- Do not add it to a changeset: it is in the changesets `ignore` list.
- Extend the double only with behaviour the real Navigation API has. A test that
  passes on invented behaviour hides a bug.
