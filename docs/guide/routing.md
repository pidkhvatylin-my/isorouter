# Routing & matching

Routes are a plain array of config objects. The same shape is used by the core
and every adapter.

```ts twoslash
import type { RouteConfig } from "@isorouter/core";
// ---cut---
interface Route {
  path?: string;
  index?: boolean;
  component?: unknown; // a value or lazy(() => import(...))
  beforeLoad?: unknown;
  metadata?: unknown; // a value or ((ctx: MetadataContext) => value)
  children?: readonly Route[];
}
```

## Path segments

| Segment      | Example        | Matches                                         |
| ------------ | -------------- | ----------------------------------------------- |
| Static       | `"about"`      | exactly `/about`                                 |
| Param        | `"users/:id"`  | `/users/42` → `params.id === "42"`              |
| Splat (`*`)  | `"files/*"`    | `/files/a/b/c` → `params["*"] === "a/b/c"` (decoded) |

```ts twoslash
import { createCoreRouter } from "@isorouter/core";

declare const Home: unknown;
declare const User: unknown;
declare const Files: unknown;
// ---cut---
const router = createCoreRouter([
  { path: "/", component: Home },
  { path: "/users/:id", component: User },
  { path: "/files/*", component: Files },
] as const);
```

## Matching priority

When several sibling routes could match, isorouter tries the most specific one
first. An index route always ranks first. Any other route is ranked by the
**sum** of its segments' weights:

- a **static** segment adds 10,
- a **param** adds 4,
- a **splat** adds 0.

The highest score wins **regardless of declaration order**, and equal scores are
broken by **source order**. So `/users/new` beats `/users/:id`, which beats
`/users/*`.

Because weights add up, a long route made of params can outrank a shorter static
one that ends in a splat: for `/files/1/2`, `/:a/:b/:c` (12) beats `/files/*`
(10). If you need both, give the param route a static segment.

A splat, `/` and a layout without a `path` all score 0, so their order matters:
declare `/` first and a catch-all `*` last.

## Index routes

`index: true` matches when the parent's path is matched **exactly**, with no
remaining segments. It's how you render content at a layout's own URL:

```ts twoslash
import { createCoreRouter } from "@isorouter/core";

declare const DashboardLayout: unknown;
declare const Overview: unknown;
declare const Settings: unknown;
// ---cut---
const router = createCoreRouter([
  {
    path: "/dashboard",
    component: DashboardLayout,
    children: [
      { index: true, component: Overview }, // /dashboard
      { path: "settings", component: Settings }, // /dashboard/settings
    ],
  },
] as const);
```

## Components are optional

A route with no `component` is still **matched** — useful as a pass-through
layout — but contributes nothing to `snapshot.components`. A matched parent
with no matching child still resolves on its own if the path is fully consumed.

## The snapshot

Every commit produces an immutable `RouterSnapshot`:

```ts twoslash
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface RouteMetadata {}
// ---cut---
interface RouterSnapshot<C> {
  /** Matched chain's components, root → leaf (routes with no component removed). */
  components: C[];
  params: Record<string, string>;
  url: URL;
  status: "idle" | "navigating" | "not-found" | "blocked" | "error";
  error: unknown;
  /** Shallow-merged metadata from the matched chain, root → leaf. */
  metadata: Partial<RouteMetadata>;
}
```

- `components` is the matched chain, root → leaf — render `components[0]` and
  let each layout pull in the next with [`<Outlet>`](./nested-layouts).
- `status` drives the loading / not-found / blocked / error UI in the adapters.

See the [core API reference](../api/core) for the full surface.

## Route metadata

A route can carry arbitrary `metadata` — a value, or a function of
[`MetadataContext`](../api/core#metadata-types)
— that the router shallow-merges **root → leaf** into `snapshot.metadata`. The
router only carries and merges this bag; it never interprets it, so applying a
`title` (or any other field) to the document is your app's job. See
[Metadata & SEO](./metadata) for the full guide, including the required
`declare module` setup.
