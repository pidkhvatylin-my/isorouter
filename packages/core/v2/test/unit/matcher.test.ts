import fc from "fast-check";
import { expect, test } from "vitest";
import { matchNotFound, matchRoutes, validateRoutes } from "#src/matcher";
import type { RouteConfig } from "#src/types";

const segment = fc.constantFrom("a", "b", "A", ":id", ":x", "é");
const pattern = fc
  .tuple(fc.array(segment, { maxLength: 3 }), fc.boolean())
  .map(([segments, splat]) => ({ path: segments.join("/"), splat }));

const { route } = fc.letrec<{ route: RouteConfig }>((tie) => ({
  route: fc.oneof(
    { maxDepth: 3 },
    fc.constant<RouteConfig>({ index: true }),
    pattern.map(({ path, splat }) => ({ path: splat ? `${path}/*` : path })),
    fc.record(
      {
        path: pattern.map(({ path }) => path),
        notFound: fc.constant("missing"),
        children: fc.array(tie("route"), { maxLength: 3 }),
      },
      { requiredKeys: ["children"] },
    ),
  ),
}));
const pathname = fc.oneof(
  fc.string().map((text) => `/${text}`),
  fc
    .array(fc.constantFrom("a", "b", "c", "%C3%A9", "%E0%A4", "", "*", ":id"))
    .map((segments) => `/${segments.join("/")}`),
);

test("MAT-10 never throws, and returns a chain of nested routes", () => {
  fc.assert(
    fc.property(fc.array(route, { maxLength: 5 }), pathname, (routes, url) => {
      validateRoutes(routes);
      for (const match of [
        matchRoutes(routes, url),
        matchNotFound(routes, url),
      ]) {
        if (!match) continue;
        let level: readonly RouteConfig[] = routes;
        for (const step of match.chain) {
          expect(level).toContain(step);
          level = step.children ?? [];
        }
        for (const value of Object.values(match.params))
          expect(value).toBeTypeOf("string");
      }
      expect(matchNotFound(routes, url)?.chain.at(-1)?.notFound).not.toBe(null);
    }),
  );
});

test("MAT-10 stays fast on long, hostile URLs", () => {
  const routes = [
    { path: ":a/:b/:c/:d/x" },
    { children: [{ path: "a", children: [{ path: "*" }] }] },
  ];
  const start = performance.now();
  matchRoutes(routes, "/a".repeat(50_000));
  matchRoutes(routes, "/".repeat(500_000));
  matchRoutes(routes, `/${"%".repeat(100_000)}`);
  expect(performance.now() - start).toBeLessThan(1000);
});

test("MAT-11 prefers more matched segments, then rank", () => {
  const screen = { notFound: "missing", children: [] };
  const pick = (routes: RouteConfig[], url: string) =>
    matchNotFound(routes, url)?.chain.map(({ path }) => path ?? "-");
  const param = { path: ":team", ...screen };
  const fixed = { path: "ops", ...screen };
  const deep = { path: ":team/:page", ...screen };
  expect(pick([param, fixed], "/ops/x")).toEqual(["ops"]);
  expect(pick([param, fixed, deep], "/ops/x/y")).toEqual([":team/:page"]);
  expect(pick([{ ...screen, children: [fixed] }], "/ops/x")).toEqual([
    "-",
    "ops",
  ]);
  expect(pick([{ ...screen, children: [fixed] }], "/x")).toEqual(["-"]);
  expect(pick([fixed], "/x")).toBeUndefined();
  expect(pick([{ path: "*", notFound: "missing" }], "/x")).toBeUndefined();
});
