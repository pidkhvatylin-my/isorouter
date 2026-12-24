---
name: create-docs
description: Write or update user-facing documentation for isorouter, meaning the VitePress pages in docs/ and the package READMEs. Use when adding a docs page, documenting an API or feature, or correcting published docs. For ARCHITECTURE.md files use sync-architecture instead.
---

# Create or update user docs

## 1. Collect facts first

- Read the source of everything you will describe, starting from the package's
  `src/index.ts`. If a symbol is not exported there, do not document it.
- Read the matching `ARCHITECTURE.md` for edge cases and known issues.
- Search the existing docs for the topic, including the READMEs. The same fact
  often appears in several places and all of them need the update.

## 2. Pick the place

- `docs/guide/`: concepts and tasks, framework-neutral.
- `docs/frameworks/<name>.md`: using one adapter.
- `docs/api/<package>.md`: reference, with signatures copied from source.
- `packages/<name>/README.md`: the npm landing page. Keep it short and link to
  the site.

A new page also needs an entry in `themeConfig.sidebar` in
`docs/.vitepress/config.ts`. The sidebar is written by hand.

## 3. Write

- One H1, sentence-case headings, no frontmatter (only `docs/index.md` has it).
- Links between pages are relative and have no extension: `./guards`.
- For the same thing in several frameworks, use `::: code-group` with the tabs
  `[Svelte 5]`, `[React]`, `[Vue 3]`.
- In `docs/guide/` and `docs/api/core.md`, use `ts twoslash` fences for new
  samples. A few older ones there are plain `ts`. Twoslash fences are
  type-checked against the built packages. Put setup above `// ---cut---`.
- `tsx`, `vue`, `svelte` and plain `ts` fences are **not** checked. Compare each
  import, prop and signature in them with the source yourself.
- `RouteMetadata` is always augmented on `@isorouter/core`, `Register` on the
  adapter package.

## 4. Verify

```sh
npm run build        # twoslash reads the built packages
npm run docs:build   # type-checks twoslash samples and checks links
npm run docs:dev     # live preview; docs:preview serves the last build
```

The site deploys only from `master`, so changes on `2.x` do not appear yet.

Report which code samples were type-checked and which you only read against the
source.
