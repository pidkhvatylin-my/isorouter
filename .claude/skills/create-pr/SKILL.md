---
name: create-pr
description: Open or update a GitHub pull request for the current branch with the gh CLI, with the right base branch, checks and description. Use when the user asks to create, open, prepare or update a PR, or to rewrite a PR title or description.
---

# Create a pull request

A request for a PR covers pushing this branch and opening a draft. It does not
cover force-pushing, merging, approving, marking ready or releasing.

## 1. Check the state

```sh
gh auth status
git status --short
git branch --show-current
```

- On `master` or `2.x`: create a branch first, named like `feat/route-metadata`.
- Uncommitted changes: show them and ask whether they belong in the PR.
- On a `changeset-release/*` branch: stop. CI owns the "Version Packages" PR.

## 2. Pick the base

```sh
git fetch origin
git rev-list --count origin/master..HEAD
git rev-list --count origin/2.x..HEAD
```

The base is the branch with fewer commits of ours on top. If the counts are
equal, or the user's request points elsewhere, ask. Breaking changes go to
`2.x`; if one sits on a `master` branch, say so before going on.

If the fetch fails on SSH authentication, the push will too. Ask the user to
load their key (`ssh-add`) and do not change the remote or gh's git settings.

## 3. Look for an existing PR

```sh
gh pr list --head <branch> --state open --json number,url,title,body,baseRefName
```

If there is one, update it in step 7 instead of opening a second. Keep what
people added to its description.

## 4. Read the whole change

```sh
git log --reverse origin/<base>..HEAD
git diff origin/<base>...HEAD
```

Describe the full diff, not the last commit. If it holds several unrelated
changes, suggest splitting it.

## 5. Check that it is ready

- Run `verify-package` for the affected packages.
- Published behaviour or types changed: `update-changelog`.
- `src/` changed: `sync-architecture`.

If a check fails, stop and report it. Commit any files these steps produce
before pushing, after telling the user.

## 6. Write the title and body

- Title: Conventional Commits, such as `feat(core): …`, `docs: …`, or `feat!: …`
  for a breaking change.
- Body: follow `.github/PULL_REQUEST_TEMPLATE.md`. Drop its comments and any
  section that does not apply. A small PR can be one paragraph.
- Lead with what changes for the user of the library, then why. Leave out
  history of how the branch was built.
- Under Testing, list only what ran and its result. Name what was skipped.
- Tick a checklist item only if it is true; remove items that do not apply.
- Check names and signatures in the text against the source.

## 7. Push and publish

Write the body to a temporary file outside the repo, so the shell does not
interpret backticks or quotes.

```sh
git push -u origin HEAD
gh pr create --draft --base <base> --title "<title>" --body-file <file>
```

For an existing PR:

```sh
gh pr edit <number> --title "<title>" --body-file <file>
```

New PRs are always drafts. Run `gh pr ready` only when the user asks. If the
push is rejected, report it; do not force it.

## 8. Report

Give the PR link, its base, the check results and anything skipped. Look at CI
with `gh pr checks <number>` only when asked.
