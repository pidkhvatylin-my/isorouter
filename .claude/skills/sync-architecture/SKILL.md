---
name: sync-architecture
description: Bring ARCHITECTURE.md, packages/core/architecture/ and package CLAUDE.md files back in line with the source. Use after changing behaviour in a package's src/, after renaming or moving files or tests, or when scripts/check-ai-docs.mjs fails.
---

# Sync architecture docs

## Steps

1. List what changed: `git diff <base>...HEAD --stat -- packages` plus
   `git status --short`.
2. Map source to docs:
   - `packages/core/src/matcher.ts`: `packages/core/architecture/matching.md`
   - `packages/core/src/router.ts`: `navigation.md`, `guards.md`, `metadata.md`
     in the same folder
   - `packages/core/src/lazy.ts`: `lazy.md`
   - `packages/core/src/types.ts`: `types.md`
   - an adapter or test-utils: its own `ARCHITECTURE.md`
   - new, moved or renamed files: also the package's `CLAUDE.md` map
3. Read the changed source in full, then the doc. Check each statement, not only
   the ones the diff seems to touch.
4. Update the doc:
   - Keep the headings: Purpose, Flow, Invariants, Edge cases, Tests, and Known
     issues when there are any.
   - Cite files and symbols, never line numbers.
   - In Tests, quote exact test names. Write "Untested" where nothing covers a
     behaviour.
   - Delete statements that are no longer true. Do not keep history.
   - State a fact once and link to it from elsewhere.
5. If behaviour is unclear from reading, run a small probe outside the repo or
   the relevant test. Do not write down a guess.
6. Run `node scripts/check-ai-docs.mjs`. It proves that names exist, not that
   the prose is right.
