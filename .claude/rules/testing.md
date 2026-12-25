---
paths:
  - "packages/*/test/**"
  - "packages/*/e2e/**"
  - "packages/test-utils/**"
  - "packages/*/vitest.config.ts"
  - "packages/*/playwright.config.ts"
---

# Testing rules

## Unit tests (vitest)

- Run one file from inside its package: `npx vitest run <file>`. By name:
  `npx vitest run -t "<name>"`.
- Simulate the browser with `FakeNavigation` from `@isorouter/test-utils`:
  `vi.stubGlobal("navigation", nav)` in `beforeEach` and
  `vi.unstubAllGlobals()` in `afterEach`. Its gaps against the real API are
  listed in `packages/test-utils/ARCHITECTURE.md`; behaviour in those gaps needs
  an e2e test.
- Core runs in vitest's default node environment. The adapters use jsdom.
- Adapter tests run against core's built `dist`. Rebuild core first if you
  changed it.
- Adapter type tests are `test/types/register.test-d.ts` and run with
  `npm run test`. They augment `Register` for the whole type-check program, so
  they cannot show what an unregistered router looks like.
- Core's type tests are in `packages/core/test/types/`. They have their own
  `tsconfig.json` and run with `npm run check`.
- Matcher changes extend `packages/core/test/unit/matcher/`. Only
  `property.test.ts` uses fast-check; `stress.test.ts` is example-based.

## E2E tests (Playwright)

- Every public package has the same five spec files: `active-link`, `guards`,
  `lazy`, `navigation`, `nested`. When shared behaviour changes, update all
  four packages. The files match, but the test titles do not fully match.
- Core runs twice: `npm run test:e2e:native -w @isorouter/core` and
  `npm run test:e2e:polyfill -w @isorouter/core`. Core specs import `test` from
  `packages/core/e2e/test.ts`, which removes the native API for the polyfill
  project.
- Under the polyfill, a plain link click is a full page load, because it
  reports `downloadRequest: ""` instead of `null`. Do not "fix" the router for
  this.

## Expectations

- A behaviour change needs a test that fails without it.
- Never weaken or skip a test to get a green run. Report the failure.
