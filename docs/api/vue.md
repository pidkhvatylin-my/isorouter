# @isorouter/vue

Vue 3 adapter. **Requires Vue ≥ 3.4.** For a walkthrough see the
[Vue guide](../frameworks/vue).

```sh
npm install @isorouter/vue
```

## Exports

| Export            | Kind        | Description                                                            |
| ----------------- | ----------- | --------------------------------------------------------------------- |
| `createRouter`    | function    | `createCoreRouter` with the component type fixed to Vue's `Component`. |
| `RouterView`      | component   | Root component — calls `start`/`stop`, renders matched component or `loading`/`notFound`/`blocked`/`error` slots. |
| `Outlet`          | component   | Renders the next component in the matched chain; nothing if no child. |
| `Link`            | component   | A plain `<a>` intercepted by the Navigation API.                      |
| `useRouter`       | composable  | The `RegisteredRouter` instance.                                      |
| `useRouterState`  | composable  | `ShallowRef<RouterSnapshot>`; fresh reference on every commit.        |
| `useParams`       | composable  | `ComputedRef<Record<string, string>>`.                               |
| `useLocation`     | composable  | `ComputedRef<URL>`.                                                   |
| `useNavigate`     | composable  | `(to, opts?) => void` delegating to `router.navigate`.               |
| `useMetadata`     | composable  | `ComputedRef<RouteMetadata>` of `snapshot.metadata`.                  |
| `lazy`            | function    | Re-exported from `@isorouter/core`.                                   |

## Types

`AnyVueRouter`, `VueComponentType`, `Register`, `RegisteredRouter`, plus the
core re-exports `BeforeLoad`, `GuardContext`, `Href`, `MetadataContext`,
`NavTarget`, `RouteConfig`, `RouteMetadata`, `RouteMetadataInput`,
`RouterOptions`, `RouterSnapshot`.

Augment `Register` to narrow `useRouter()` and `useNavigate()` to the concrete
router type — see [Type-safe navigation](../guide/type-safe-navigation#module-augmentation).

## `<RouterView>` slots

| Slot       | Shown when                                                              |
| ---------- | --------------------------------------------------------------------- |
| `loading`  | no matched root component yet; none of the others applies.          |
| `notFound` | `snapshot.status === "not-found"`.                                     |
| `blocked`  | `snapshot.status === "blocked"` (first load only).                     |
| `error`    | `snapshot.status === "error"` — receives `{ error: snapshot.error }`.  |

## `<Link>` props

`href`, `activeClass` (default `"active"`, applied as the element's `class`),
`exact`. Sets `aria-current="page"` when active; default slot is rendered as the
link's children. Must be used within `<RouterView>`. See
[Links & active state](../guide/links).

## Composables

All must be used within `<RouterView>` (they `inject` the provided router).
`useRouterState()`'s subscription is torn down automatically via
`onScopeDispose`.

> Bridge primitive: `shallowRef(snapshot)` + `subscribe` — the snapshot is
> already immutable, so shallow-ref replacement is exactly right (no deep proxy).
