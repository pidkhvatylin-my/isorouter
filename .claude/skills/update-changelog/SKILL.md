---
name: update-changelog
description: Write or update a changeset, the source of every package changelog in this repo. Use when a change affects published behaviour or types of @isorouter/core, react, vue or svelte, or when the user asks for a changelog entry, release note or changeset.
---

# Update the changelog

`packages/*/CHANGELOG.md` is generated from `.changeset/*.md` by
`changeset version`. Write the changeset; never edit the changelog.

## Steps

1. See what changed. Use the PR's target branch as the base; ask if it is
   unclear.

   ```sh
   git status --short
   git diff <base>...HEAD --stat -- packages/*/src packages/*/package.json
   git diff HEAD -- packages/*/src
   ls .changeset
   ```

2. Decide whether one is needed. Docs, tests, CI, tooling and
   `@isorouter/test-utils` do not need one. Say so and stop.
3. If a pending changeset already covers this change, update it instead of
   adding another. Do not touch files in `.changeset/pre/`: they are already
   consumed.
4. Pick the packages. List each package whose published behaviour or types
   changed. A core change that adapters re-export or surface affects them too.
   For a lockstep release, list all four.
5. Pick the bump by what a user must do:
   - `major`: existing code can break or behave differently.
   - `minor`: new, backwards-compatible API.
   - `patch`: a fix with no API change.
6. Write `.changeset/<short-kebab-name>.md`:

   ```md
   ---
   "@isorouter/core": minor
   "@isorouter/react": minor
   ---

   One sentence on what changed, from the user's side.

   Details, and for a breaking change a before/after migration example.
   ```

7. Check every name and signature in the text against `src/index.ts` of the
   package. Then run `npx changeset status` and report the planned bumps.

Do not run `changeset version` or `changeset publish` unless the user asks.
