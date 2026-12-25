// A program of its own: the required field below would leak into other tests.
import { expectTypeOf } from "vitest";
import { createCoreRouter } from "../../src/index";
import type { RouteConfig, RouterSnapshot } from "../../src/index";

declare module "../../src/types" {
  interface RouteMetadata {
    title: string;
    robots?: string;
  }
}

// ── Reading: any field can be missing, e.g. on a not-found page ──────────────
declare const snapshot: RouterSnapshot<unknown>;
expectTypeOf(snapshot.metadata.title).toEqualTypeOf<string | undefined>();

createCoreRouter([{ path: "/" }] as const, {
  onCommit: ({ metadata }) => {
    // @ts-expect-error - `title` may be undefined
    document.title = metadata.title;
  },
});

// ── Writing: a route that declares metadata declares the required fields ─────
({ path: "/", metadata: { title: "Home" } }) satisfies RouteConfig;
({ path: "/", metadata: () => ({ title: "Home" }) }) satisfies RouteConfig;
// @ts-expect-error - `title` is required
({ path: "/", metadata: { robots: "noindex" } }) satisfies RouteConfig;
const late = () => Promise.resolve({ title: "Home" });
// @ts-expect-error - metadata functions are synchronous
({ path: "/", metadata: late }) satisfies RouteConfig;

// ── The 1.x `title` field is an error, not silently ignored ──────────────────
// @ts-expect-error - use `metadata`
createCoreRouter([{ path: "/", title: "Home" }] as const);
// @ts-expect-error - use `metadata`
createCoreRouter([{ path: "/", children: [{ title: "Home" }] }] as const);
