# Typed paths

Source: the "Compile-Time Path Templates" section of `src/types.ts`.

## Purpose

Derive the paths `navigate` accepts from the route config, so most typos fail to
compile.

## Flow

1. `RouteTemplate` walks the route tuple and joins nested paths into templates.
2. `Href` replaces params and a trailing splat with `string`.
3. `NavTarget` adds the forms with a query or a hash.
4. `ResolveRegister` lets adapters swap their fallback router type for the user's
   router, through the `Register` interface.

## Invariants

- The routes must be a tuple type. An inline array passed to `createCoreRouter`
  is inferred as one; routes kept in a separate variable need `as const`.
- Types are a compile-time aid. Matching never uses them.
- `Link`'s `href` is a plain string in every adapter. Only `navigate` is typed.
- There are no optional params.

## Edge cases

Accepted by the types, but not matched at runtime:

- For `c/:city`, the path `/c/a/b`: the inserted `string` also covers slashes.

Matched at runtime, but rejected by the types:

- Children of a route without a `path`. See Known issues.
- The own URL of a layout that has no component and no index child.
- `/files` for `files/*`, and any trailing slash on a static path.

A query and a hash together, as in `/c/a?x=1#h`, are accepted.

## Known issues

- **Pathless parents drop their children.** `OneRoute` yields `never` for a route
  without a `path`, so valid paths below it are rejected.
- **Unregistered or non-tuple routes give `never`.** `AnyRouter`, and any adapter
  used without `Register`, has a `navigate` that accepts nothing. The React and
  Vue pages on the docs site claim it accepts any string.

## Tests

Untested in core. Each adapter's `test/types/register.test-d.ts` covers known and
unknown static paths and the `Register` mechanism.
