import { createCoreRouter } from "#router";
import type {
  AnyRouter,
  ExtractParams,
  Href,
  ResolveRegister,
  RouteConfig,
} from "#router";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
const expectType = <T extends true>(): T | undefined => undefined;

const routes = [
  { path: "/" },
  { children: [{ path: "about" }, { children: [{ path: "deep/" }] }] },
  { path: "/users/", children: [{ index: true }, { path: ":id" }] },
  { path: "dash", children: [{ path: "stats" }] },
  { path: "files/*" },
  { path: "c/:city/:street/map" },
] as const;

// TYP-1, TYP-2, TYP-3, TYP-4
expectType<
  Equal<
    Href<typeof routes>,
    | "/"
    | "/about"
    | "/deep"
    | "/users"
    | `/users/${string}`
    | "/dash"
    | "/dash/stats"
    | "/files"
    | `/files/${string}`
    | `/c/${string}/${string}/map`
  >
>();

const router = createCoreRouter(routes);
router.navigate("/");
router.navigate("/users/1?tab=x#bio");
router.navigate("/about#team");
router.navigate("/?q=1", { replace: true, state: { a: 1 } });
// @ts-expect-error TYP-1 unknown path
router.navigate("/nope");
// @ts-expect-error TYP-1 a child of a nested route needs its parent
router.navigate("/stats");
// @ts-expect-error TYP-1 paths start with a slash
router.navigate("about");

// TYP-2 children of an index route never match
expectType<
  Equal<Href<[{ index: true; children: [{ path: "never" }] }]>, "/">
>();

// TYP-5
declare const anyRouter: AnyRouter;
anyRouter.navigate("/anything");
declare const list: RouteConfig<string>[];
createCoreRouter(list).navigate("/anything");
expectType<Equal<Href<RouteConfig[]>, string>>();

// TYP-6
expectType<Equal<ExtractParams<"/concerts/:city">, { city: string }>>();
expectType<Equal<ExtractParams<"a/:b/c/:d">, Record<"b" | "d", string>>>();
expectType<Equal<ExtractParams<"files/*">, { "*": string }>>();
expectType<Equal<ExtractParams<"/">, Record<never, string>>>();

// TYP-7 an adapter with an empty interface that the app augments
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface EmptyRegister {}
interface Register {
  router: typeof router;
}
expectType<Equal<ResolveRegister<EmptyRegister, AnyRouter>, AnyRouter>>();
expectType<Equal<ResolveRegister<Register, AnyRouter>, typeof router>>();

// TYP-9
const inline = createCoreRouter([{ path: "a", children: [{ path: "b" }] }]);
inline.navigate("/a/b");
// @ts-expect-error TYP-9 inferred as a tuple
inline.navigate("/b");

// Every registered router can be used as the fallback type.
export const widened: AnyRouter = router;
