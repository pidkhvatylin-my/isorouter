# Types and public API

## Exports of `index.ts`

- Values: `createCoreRouter`, `Router`, `lazy`, `isLazy`.
- Types: `AnyRouter`, `Awaitable`, `BeforeLoad`, `ExtractParams`, `GuardContext`,
  `Href`, `LazyComponent`, `MetadataContext`, `NavigateOptions`, `NavTarget`,
  `Params`, `ResolveRegister`, `RouteConfig`, `RouteMetadata`,
  `RouteMetadataInput`, `RouterOptions`, `RouterSnapshot`, `RouterStatus`.

## Runtime types

```ts
type Awaitable<T> = T | Promise<T>;
type Params = Record<string, string>;
type RouterStatus = "idle" | "navigating" | "not-found" | "blocked" | "error";

/** Empty on purpose. Apps add fields by augmenting this module. */
interface RouteMetadata {}

interface MetadataContext {
  params: Params;
  url: URL;
  pathname: string;
}

type RouteMetadataInput =
  | RouteMetadata
  | ((context: MetadataContext) => RouteMetadata);

interface GuardContext extends MetadataContext {
  signal: AbortSignal;
  navigationType: NavigationType; // DOM lib: "push" | "replace" | "reload" | "traverse"
}

type BeforeLoad = (context: GuardContext) => Awaitable<void | boolean | string>;

/** In lazy.ts, see screens.md. */
function lazy<C>(loader: () => Promise<{ default: C }>): LazyComponent<C>;
function isLazy(value: unknown): value is LazyComponent<unknown>;

interface LazyComponent<C> {
  /** Loads once; see SCR-1 to SCR-4. */
  load(): Promise<C>;
  /** The component, once loaded. */
  resolved: C | undefined;
}

interface RouteConfig<C = unknown> {
  path?: string;
  index?: boolean;
  component?: C | LazyComponent<C>;
  loading?: C;
  error?: C;
  notFound?: C;
  beforeLoad?: BeforeLoad;
  metadata?: RouteMetadataInput;
  children?: readonly RouteConfig<C>[];
  /** Always a type error: titles belong in `metadata`. */
  title?: never;
}

interface RouterSnapshot<C = unknown> {
  components: C[];
  params: Params;
  url: URL;
  status: RouterStatus;
  error: unknown;
  metadata: Partial<RouteMetadata>;
}

interface RouterOptions<C = unknown> {
  scroll?: NavigationScrollBehavior; // DOM lib: "after-transition" | "manual"
  onError?: (error: unknown) => void;
  onCommit?: (snapshot: RouterSnapshot<C>) => void;
}

interface NavigateOptions {
  replace?: boolean;
  state?: unknown;
}
```

## Router

```ts
class Router<const R extends readonly RouteConfig<any>[], C = unknown> {
  constructor(routes: R, options?: RouterOptions<C>);
  subscribe(listener: (snapshot: RouterSnapshot<C>) => void): () => void;
  getSnapshot(): RouterSnapshot<C>;
  start(): void;
  stop(): void;
  navigate(to: NavTarget<R>, options?: NavigateOptions): NavigationResult;
  back(): void;
  forward(): void;
  isActive(href: string, options?: { exact?: boolean }): boolean;
}

/** Same as `new Router(routes, options)`. */
function createCoreRouter<
  const R extends readonly RouteConfig<any>[],
  C = unknown,
>(routes: R, options?: RouterOptions<C>): Router<R, C>;

type AnyRouter = Router<any, any>; // in types.ts
```

`subscribe` and `getSnapshot` must work when detached from the router
(`const { subscribe } = router`), because UI libraries pass them around: make them
arrow-function properties.

`onError` must not throw; nothing guards against it.

## Compile-time paths

`Href<R>` is the union of paths the route tuple `R` can match.

1. If `R` is `any`, or an array whose `length` type is `number` (not a tuple),
   `Href<R>` is `string`.
2. Otherwise, walk each route with the path of its ancestors:
   - the route's own path is `path`, or empty when it has none or is an index
     route. Leading and trailing slashes do not matter;
   - a route contributes its own full path if it is an index route, has no
     `children`, or has a `path`. A pathless layout contributes nothing itself;
   - every route except an index route contributes the paths of its `children`.
3. A `:param` segment becomes `${string}`. A final `*` contributes two paths: the
   path without it, and the path with `${string}` in its place.
4. The empty full path is `"/"`.

`NavTarget<R>` is `Href<R>`, or any `Href<R>` followed by `?${string}` or
`#${string}`.

`ExtractParams<Path>` maps a path pattern to an object type with one `string`
property per `:param`, and `"*"` for a splat. A path with no params gives
`Record<never, string>`.

`ResolveRegister<Registry, Fallback>` is `Registry["router"]` if the interface
`Registry` has a `router` member, otherwise `Fallback`. Adapters declare an empty
`Register` interface that apps augment.

## Requirements

- **TYP-1** `navigate` accepts the paths of the config, with an optional query,
  hash, or both, and rejects any other path.
- **TYP-2** Children of a pathless layout, at any depth, are accepted.
- **TYP-3** The own path of a layout with a `path` is accepted, as it is matched at
  runtime ([MAT-7](./matching.md)).
- **TYP-4** `files/*` accepts both `/files` and `/files/a/b`.
- **TYP-5** `AnyRouter`, and a router whose routes are not a tuple, accept any
  string.
- **TYP-6** `ExtractParams` works as described.
- **TYP-7** `ResolveRegister` picks the augmented router, else the fallback.
- **TYP-8** Augmenting `RouteMetadata` types both the route's `metadata` and
  `snapshot.metadata`, whose fields are all optional. `title` directly on a route
  is an error.
- **TYP-9** Routes passed inline are inferred as a tuple without `as const`.

## Examples

```ts
const routes = [
  { path: "/" },
  { children: [{ path: "about" }] }, // pathless layout
  { path: "users", children: [{ index: true }, { path: ":id" }] },
  { path: "files/*" },
] as const;

// Href<typeof routes>:
//   "/" | "/about" | "/users" | `/users/${string}` | "/files" | `/files/${string}`
// ExtractParams<"/users/:id"> → { id: string }
// ExtractParams<"files/*">    → { "*": string }
```
