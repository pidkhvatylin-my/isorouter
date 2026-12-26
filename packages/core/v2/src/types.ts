/* eslint-disable @typescript-eslint/no-explicit-any -- `any` erases the route
   and component types; `unknown` does not satisfy these constraints. */
import type { Router } from "./router";

export type Awaitable<T> = T | Promise<T>;
export type Params = Record<string, string>;
export type RouterStatus =
  | "idle"
  | "navigating"
  | "not-found"
  | "blocked"
  | "error";

/** Empty on purpose: apps add fields by augmenting this module. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RouteMetadata {}

export interface MetadataContext {
  params: Params;
  url: URL;
  pathname: string;
}

export type RouteMetadataInput =
  | RouteMetadata
  | ((context: MetadataContext) => RouteMetadata);

export interface GuardContext extends MetadataContext {
  /** Aborts when this navigation is superseded, stopped or cancelled. */
  signal: AbortSignal;
  navigationType: NavigationType;
}

/** `false` blocks, a string redirects, anything else allows. */
export type BeforeLoad = (
  context: GuardContext,
) => Awaitable<void | boolean | string>;

export interface LazyComponent<C> {
  load(): Promise<C>;
  /** The component, once loaded. */
  resolved: C | undefined;
}

export interface RouteConfig<C = unknown> {
  path?: string;
  index?: boolean;
  component?: C | LazyComponent<C>;
  /** Shown while a component at or below this route loads. */
  loading?: C;
  /** Shown when this route, or one below it, fails to open. */
  error?: C;
  /** Shown below this layout for a URL that no route matches. */
  notFound?: C;
  beforeLoad?: BeforeLoad;
  metadata?: RouteMetadataInput;
  children?: readonly RouteConfig<C>[];
  /** Always a type error: titles belong in `metadata`. */
  title?: never;
}

export interface RouterSnapshot<C = unknown> {
  components: C[];
  params: Params;
  url: URL;
  status: RouterStatus;
  error: unknown;
  metadata: Partial<RouteMetadata>;
}

export interface RouterOptions<C = unknown> {
  scroll?: NavigationScrollBehavior;
  onError?: (error: unknown) => void;
  onCommit?: (snapshot: RouterSnapshot<C>) => void;
}

export interface NavigateOptions {
  replace?: boolean;
  state?: unknown;
}

export type AnyRouter = Router<any, any>;

/** `Registry["router"]` if the app has augmented it, else `Fallback`. */
export type ResolveRegister<Registry, Fallback> = Registry extends {
  router: infer Registered;
}
  ? Registered
  : Fallback;

// Compile-time paths

type Trim<Path extends string> = Path extends `/${infer Rest}`
  ? Trim<Rest>
  : Path extends `${infer Rest}/`
    ? Trim<Rest>
    : Path;

/** `Base` is empty or starts with a slash; so is the result. */
type Join<Base extends string, Path extends string> =
  Trim<Path> extends "" ? Base : `${Base}/${Trim<Path>}`;

type OwnPath<Route> = Route extends { index: true }
  ? ""
  : Route extends { path: infer Path extends string }
    ? Path
    : "";

type MatchesAlone<Route> = Route extends { index: true } | { path: string }
  ? true
  : Route extends { children: readonly unknown[] }
    ? false
    : true;

/** Distributes over a union of routes. */
type RoutePaths<Route, Base extends string> = Route extends unknown
  ?
      | (MatchesAlone<Route> extends true ? Join<Base, OwnPath<Route>> : never)
      | (Route extends { index: true }
          ? never
          : Route extends {
                children: infer Children extends readonly unknown[];
              }
            ? RoutePaths<Children[number], Join<Base, OwnPath<Route>>>
            : never)
  : never;

/** Replaces params, and splits a splat into "nothing" and "anything". */
type Fill<Path extends string> = Path extends `${infer Head}/*`
  ? Fill<Head> | `${Fill<Head>}/${string}`
  : Path extends `${infer Head}/:${string}/${infer Tail}`
    ? `${Fill<Head>}/${string}${Fill<`/${Tail}`>}`
    : Path extends `${infer Head}/:${string}`
      ? `${Fill<Head>}/${string}`
      : Path;

type OrRoot<Path extends string> = Path extends "" ? "/" : Path;

type IsAny<T> = 0 extends 1 & T ? true : false;

/** Every path the routes can match, as a union of template strings. */
export type Href<Routes extends readonly RouteConfig<any>[]> =
  IsAny<Routes> extends true
    ? string
    : number extends Routes["length"]
      ? string
      : OrRoot<Fill<RoutePaths<Routes[number], "">>>;

export type NavTarget<Routes extends readonly RouteConfig<any>[]> =
  | Href<Routes>
  | `${Href<Routes>}?${string}`
  | `${Href<Routes>}#${string}`;

type ParamNames<Path extends string> =
  Path extends `${infer Segment}/${infer Rest}`
    ? ParamNames<Segment> | ParamNames<Rest>
    : Path extends `:${infer Name}`
      ? Name
      : Path extends "*"
        ? "*"
        : never;

export type ExtractParams<Path extends string> = Record<
  ParamNames<Path>,
  string
>;
