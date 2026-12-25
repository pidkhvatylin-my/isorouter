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
first. An index route always ranks first. Other routes are compared **segment by
segment, left to right**, and the first difference decides:

1. a **static** segment (`users`),
2. a **param** (`:id`),
3. the **end of the path**, when one route is shorter than the other,
4. a **splat** (`*`).

This holds **regardless of declaration order**. Only routes that tie on every
segment fall back to **source order**. So `/users/new` beats `/users/:id`, which
beats `/users/*`.

An earlier segment always outweighs the later ones: for `/files/1/2`, `/files/*`
beats `/:a/:b/:c`, and for `/a/b/c`, `/a/:y/:z` beats `/:x/b/c`.

A catch-all `*` ranks below everything else, including `/` and a layout without
a `path`, so you can declare it anywhere. `/` and a layout without a `path` tie:
if the layout has no index route, declare `/` before it.

Ranking looks only at the routes of one level, not at their children. A sibling
`:id` therefore beats a layout without a `path` that contains `about`.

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
