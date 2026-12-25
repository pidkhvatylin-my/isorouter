# React

`@isorouter/react` wraps the core router's immutable-snapshot external store
with `useSyncExternalStore`, so navigation re-renders stay correct and tear-free
under React 18's concurrent renderer.

**Requires React ≥ 18.** `@isorouter/core` is installed automatically.

```sh
npm install @isorouter/react
```

::: tip Live demo
A full working demo with guards, lazy loading, nested layouts and type-safe
navigation is available on
[StackBlitz](https://stackblitz.com/github/pidkhvatylin-my/isorouter/tree/master/demos/react)
— every key concept is annotated inline.
:::

## Quick start

```tsx
import { createRoot } from "react-dom/client";
import { createRouter, Router, Outlet } from "@isorouter/react";

const router = createRouter([
  { path: "/", component: Home },
  { path: "about", component: About },
  {
    path: "dashboard",
    component: DashboardLayout,
    children: [
      { index: true, component: Overview },
      { path: "settings", component: Settings },
    ],
  },
] as const);

function DashboardLayout() {
  return (
    <div>
      <h1>Dashboard</h1>
      <Outlet />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <Router router={router} notFound={<p>Not found</p>} />,
);
```

`createRouter` is `createCoreRouter` with the component type fixed to a React
`ComponentType`. `<Router>` calls `router.start()` on mount and `router.stop()`
on unmount.

## Components

### `<Router>`

```tsx
<Router
  router={router}
  loading={<Spinner />}
  notFound={<NotFound />}
  blocked={<NoAccess />}
  error={(err) => <ErrorPage error={err} />}
/>
```

- `notFound` — rendered when `snapshot.status === "not-found"`.
- `blocked` — rendered when `snapshot.status === "blocked"`: a guard returned
  `false` on the first load, so there was no page to go back to.
- `error` — called with `snapshot.error` when `snapshot.status === "error"`.
- `loading` — when there's no matched root component yet (e.g. before the first
  commit) and none of the others applies.

Otherwise renders the root matched component, `snapshot.components[0]`.

### `<Outlet>`

Renders the next component in the matched chain at the current nesting depth;
renders nothing when there's no matching child. Use it inside a layout.

### `<Link>`

```tsx
<Link href="/dashboard" activeClassName="active" exact>
  Dashboard
</Link>
```

A plain `<a>` intercepted by the Navigation API — extends
`AnchorHTMLAttributes<HTMLAnchorElement>` and forwards `ref` and any other
props. `activeClassName` is appended to `className` when
`router.isActive(href, { exact })` (default `"active"`); when active, also sets
`aria-current="page"`. See [Links & active state](../guide/links).

## Hooks

All hooks must be used within `<Router>`.

| Hook                 | Returns                                                                        |
| -------------------- | ----------------------------------------------------------------------------- |
| `useRouter()`        | the `Router` instance.                                                         |
| `useRouterState()`   | the current `RouterSnapshot`, re-rendering on every commit.                    |
| `useParams<P>()`     | `snapshot.params`, typed as `P`.                                               |
| `useLocation()`      | `snapshot.url`.                                                                |
| `useNavigate()`      | a referentially-stable `(to, opts?) => void` bound to `router.navigate`.       |
| `useMetadata()`      | `snapshot.metadata`, re-rendering on every commit.                              |

```tsx
import { useParams, useNavigate } from "@isorouter/react";

function User() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  return <button onClick={() => navigate("/")}>User {id} — go home</button>;
}
```

`useNavigate()` is referentially stable, so it's safe in `useEffect` dependency
arrays and `useCallback` bodies without re-subscribing.

## Route metadata

A route can declare `metadata` — an arbitrary bag, shallow-merged root → leaf
over the matched chain, that the router carries but never interprets:

```ts
declare module "@isorouter/core" {
  interface RouteMetadata {
    title?: string;
  }
}

{ path: "about", metadata: { title: "About" }, component: About }
```

`metadata` can also be a synchronous function of
[`MetadataContext`](../api/core#metadata-types) — useful for dynamic titles
from URL params:

```ts
{
  path: "users/:id",
  metadata: (ctx) => ({ title: `User #${ctx.params.id}` }),
  component: lazy(() => import("./User")),
}
```

`RouteMetadata` is empty by default — the `declare module` augmentation above
is required before `snapshot.metadata.title` (or `useMetadata().title`)
type-checks, and it must always target `"@isorouter/core"`, never
`"@isorouter/react"`. Read it with `useMetadata()`. React 19 hoists a
`<title>` rendered anywhere in the tree into `<head>`:

```tsx
import { useMetadata } from "@isorouter/react";

function Head() {
  const metadata = useMetadata();

  return <title>{metadata.title ?? "My app"}</title>;
}
```

On React 18 there's no hoisting — fall back to a `useEffect` writing
`document.title` directly.

isorouter never touches `document` itself — see [Metadata &
SEO](../guide/metadata) for the merge rule and more recipes, including the
simpler `onCommit` option.

## Module augmentation

Augmenting the `Register` interface narrows `useRouter()` and `useNavigate()`
to the **concrete** router type everywhere in the project — including across
package boundaries:

```ts
// router.ts
import { createRouter } from "@isorouter/react";

export const router = createRouter([
  { path: "/", component: Home },
  { path: "/about", component: About },
] as const);

declare module "@isorouter/react" {
  interface Register {
    router: typeof router;
  }
}
```

Place the `declare module` block in the same file as `createRouter`. TypeScript
merges it globally — `useNavigate()` in any component now accepts only
`"/"` or `"/about"`, and invalid paths become compile-time errors.

Without the augmentation `useRouter()` returns `AnyReactRouter`, and the path
parameter of `useNavigate()` has type `never`, so TypeScript rejects every path.
Register your router before you use `useNavigate()`.

See [Type-safe navigation → Module augmentation](../guide/type-safe-navigation#module-augmentation).

## See also

- [Type-safe navigation](../guide/type-safe-navigation)
- [Navigation guards](../guide/guards)
- [Nested layouts](../guide/nested-layouts)
- [`@isorouter/react` API reference](../api/react)
