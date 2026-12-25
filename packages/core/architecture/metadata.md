# Metadata

Source: `#buildMetadata` in `src/router.ts`. Types: `RouteMetadata`,
`MetadataContext` and `RouteMetadataInput` in `src/types.ts`.

## Purpose

Carry data defined on routes, such as a title, into the snapshot. Core merges it
and never interprets it.

## Flow

1. After components have loaded, `#buildMetadata` walks the chain root to leaf.
2. A function is called with the context; an object is used as is.
3. `assertMetadata` rejects anything but an object with a `TypeError`, which gives
   status `error` and calls `onError`. `null` and `undefined` count as no
   metadata.
4. Results are shallow-merged, so a child's key replaces its parent's and other
   keys are inherited.
5. The result is published as `snapshot.metadata`, in the same emit as the
   components.

## Invariants

- Core never writes to `document`. Apps apply metadata, usually in `onCommit`.
- `RouteMetadata` is empty on purpose. Users declare fields by augmenting
  `@isorouter/core`, also when they use an adapter.
- Every field is optional when read: `snapshot.metadata` is a
  `Partial<RouteMetadata>`. A route that declares metadata must set the required
  fields.
- `title` on a route is a type error, so configs from 1.x do not lose their
  titles unnoticed. At runtime it is ignored.
- Metadata functions do not run for blocked, redirected or aborted navigations.
- Metadata is `{}` for `not-found`, `blocked` and `error`. That object is frozen,
  because every router shares it.

## Edge cases

- **The merge is shallow.** A nested object replaces the parent's whole object.
- **Functions must be synchronous.** An async function yields a promise, which is
  an error. If that promise rejects, only the router's own error is reported.
- **A function that throws** turns the commit into `error`, although the
  components had loaded.
- **Context.** At runtime the function receives the full guard context. Only
  `params`, `url` and `pathname` are part of the contract.

## Tests

`test/types/metadata.test-d.ts` covers the types.

`test/unit/router.test.ts`:

- "shallow-merges root -> leaf, child keys overriding parent keys"
- "carries a parent-only key down to a leaf that declares no metadata"
- "invokes the function form with { params, url, pathname }"
- "is {} on a not-found navigation"
- "is not invoked for a blocked navigation"
- "shares one frozen empty object, so a write cannot leak between routers"
- "treats a function that returns nothing as no metadata"
- "reports a metadata function that throws"
- "lands in the same snapshot as components on commit"

A table test there covers promises, strings and arrays.
