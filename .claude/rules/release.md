---
paths:
  - ".changeset/**"
  - "package.json"
  - "packages/*/package.json"
  - "packages/*/CHANGELOG.md"
  - ".github/workflows/**"
---

# Release rules

- A change to the published behaviour or types of core, React, Vue or Svelte
  needs a changeset (skill: `update-changelog`). Docs, CI, tests, tooling and
  `@isorouter/test-utils` do not.
- Package changelogs are written by `changeset version`. Never edit them by
  hand.
- The four public packages are `linked`, not `fixed`, in
  `.changeset/config.json`. Packages that release together get the same version,
  but linking does not pull in a package that has no changeset. An adapter is
  pulled in only when core's new version leaves its dependency range. For a
  lockstep release, list all four packages in the changeset.
- Never list `@isorouter/test-utils` in a changeset. It is ignored, and mixing
  it with a public package makes changesets fail.

## Channels

- `master` is the stable line. The `release` job in `.github/workflows/ci.yml`
  opens a "Version Packages" PR and publishes to `latest` when it is merged. It
  needs the `NPM_TOKEN` repository secret.
- The docs site deploys only from `master` (`.github/workflows/docs.yml`), so
  docs changes on `2.x` stay unpublished until they reach `master`.
- `2.x` is the next-major line, in changesets pre mode (`.changeset/pre.json`).
  Alphas are published by hand; the steps are in `CONTRIBUTING.md`.
- Publish only with `changeset publish`, which honours pre mode. A bare
  `npm publish` would target `latest`.
- Do not add `publishConfig.tag` to a package: it would send stable releases to
  the wrong dist-tag.
- Do not version, publish, tag or push unless the user asks for that step.
- Security fixes ship through a changeset like any other fix. A GHSA or CVE is
  optional.
