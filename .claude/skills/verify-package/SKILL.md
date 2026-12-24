---
name: verify-package
description: Run the pre-PR checks (build, types, lint, format, unit and e2e tests) for the packages a change affects, in the right order. Use before calling a change in packages/ done, before opening a PR, or when asked to verify or test a package.
---

# Verify affected packages

## 1. Pick the packages

- `packages/core` or `packages/test-utils` changed: core and all three adapters.
- One adapter changed: that adapter.
- Only docs changed: `npm run build && npm run docs:build`.

## 2. Build

Core goes first, always. The adapters resolve it through `dist`.

```sh
npm run build -w @isorouter/core
npm run build -w @isorouter/<adapter>
```

## 3. Check and test

These do not depend on each other, so run packages in parallel.

```sh
npm run check -w @isorouter/<package>
npm run test -w @isorouter/<package>
npm run test:e2e -w @isorouter/<package>
```

- E2e needs `npx playwright install chromium` once per machine. For core,
  `test:e2e` covers both the native API and the polyfill.
- `@isorouter/test-utils` has no build and no tests. Run its `check`, then the
  unit tests of the four public packages.
- If only formatting or lint fails: `npm run format -w …`, `npm run lint:fix -w …`.

## 4. Docs and changeset

- `node scripts/check-ai-docs.mjs`. If `src/` changed, use `sync-architecture`.
- If published behaviour or types changed, use `update-changelog`.

## 5. Report

List each package with the commands that ran and their result. Quote failures.
Name anything you skipped, such as e2e without a browser.
