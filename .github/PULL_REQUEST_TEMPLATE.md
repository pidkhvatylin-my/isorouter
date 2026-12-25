<!--
Title: Conventional Commits, e.g. "feat(core): …", "fix: …", "docs: …".
Add "!" for a breaking change ("feat!: …") and target the 2.x branch.
Remove sections that do not apply. A small PR can be one paragraph.
-->

## Summary

<!-- What changes, from the point of view of someone using the library. -->

## Motivation

<!-- Why it is needed. Link the issue if there is one: "Closes #123". -->

## Changes

<!-- The main changes, and any design decision a reviewer should know about. -->

## Migration

<!-- Breaking changes only: a before/after example. -->

## Testing

<!-- What you ran and the result. Say what you skipped. -->

## Checklist

<!-- Remove items that do not apply. -->

- [ ] One logical change
- [ ] `npm run build` and `npm run check` pass for the affected packages
- [ ] Tests added or updated; unit and e2e tests pass
- [ ] Changeset added (`npx changeset`) if published behaviour or types changed
- [ ] Package `README.md` and docs updated if the public API changed
- [ ] `ARCHITECTURE.md` updated if behaviour in `src/` changed
