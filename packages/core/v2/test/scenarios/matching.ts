import { equal, ok, open, Page, scenario } from "./harness";
import type { Env, Routes } from "./harness";

/** Names every route by its path, so a chain reads as `users > :id`. */
function named(routes: Routes): Routes {
  return routes.map((route) => ({
    component: route.index ? "index" : (route.path ?? "layout"),
    ...route,
    ...(route.children && { children: named(route.children) }),
  }));
}

async function expectMatches(
  env: Env,
  routes: Routes,
  expected: Record<string, [string, Record<string, string>?] | null>,
): Promise<void> {
  const page = await open(env, named(routes));
  for (const [url, match] of Object.entries(expected)) {
    await page.go(url);
    const { status, components, params } = page.snapshot;
    const actual =
      status === "not-found" ? null : [components.join(" > "), params];
    equal(actual, match && [match[0], match[1] ?? {}], url);
  }
}

const p = (path: string, ...children: Routes): Routes[number] =>
  children.length ? { path, children } : { path };
const layout = (...children: Routes): Routes[number] => ({ children });
const index = { index: true };

export const matching = [
  // Vue Router "pathRanking" and React Router "path-matching-test".
  scenario("MAT-1 the most specific route wins, in any order", async (env) => {
    const paths = [
      "*",
      ":one/:two/:three/:four",
      "files",
      "files/*",
      "/",
      ":id",
      "groups/:id/users/*",
      "groups/:id/users/:user",
      "groups/main/users/me",
      "groups/:id/users/me",
      "groups/main",
      "groups/:id",
    ];
    const expected = {
      "/": ["/"],
      "/files": ["files"],
      "/files/x/y": ["files/*", { "*": "x/y" }],
      "/groups/main": ["groups/main"],
      "/groups/1": ["groups/:id", { id: "1" }],
      "/groups/main/users/me": ["groups/main/users/me"],
      "/groups/1/users/me": ["groups/:id/users/me", { id: "1" }],
      "/groups/1/users/2": ["groups/:id/users/:user", { id: "1", user: "2" }],
      "/groups/1/users/2/3": ["groups/:id/users/*", { id: "1", "*": "2/3" }],
      "/1/2/3/4": [
        ":one/:two/:three/:four",
        { one: "1", two: "2", three: "3", four: "4" },
      ],
      "/no/where": ["*", { "*": "no/where" }],
    } satisfies Record<string, [string, Record<string, string>?]>;
    await expectMatches(
      env,
      paths.map((path) => p(path)),
      expected,
    );
  }),

  scenario("MAT-1 the leftmost different segment decides", (env) =>
    expectMatches(env, [p("/"), p(":y/b"), p("a/:x"), p("a", p("b"))], {
      "/a/b": ["a/:x", { x: "b" }],
      "/z/b": [":y/b", { y: "z" }],
    }),
  ),

  scenario("MAT-1 declaration order breaks ties", (env) =>
    expectMatches(env, [p("/"), p(":first"), p(":second")], {
      "/x": [":first", { first: "x" }],
    }),
  ),

  // React Router "params-decode-test", Vue Router "urlEncoding", path-to-regexp "cases".
  scenario("MAT-2 decodes params, splats and static segments", (env) =>
    expectMatches(env, [p("/"), p("café"), p("u/:id"), p("f/*")], {
      "/caf%C3%A9": ["café"],
      "/u/a%2Fb": ["u/:id", { id: "a/b" }],
      "/u/%E0%A4%A": ["u/:id", { id: "%E0%A4%A" }],
      "/f/a%20b/c": ["f/*", { "*": "a b/c" }],
      "/f": ["f/*", { "*": "" }],
      "/u/@me": ["u/:id", { id: "@me" }],
    }),
  ),

  // wouter "path-normalization", preact-iso "should strip trailing slashes".
  scenario("MAT-3 ignores extra slashes but not case", (env) =>
    expectMatches(env, [p("/"), p("/Users/:id/")], {
      "/Users/1/": ["/Users/:id/", { id: "1" }],
      "/Users//1": ["/Users/:id/", { id: "1" }],
      "/users/1": null,
    }),
  ),

  // React Router "greedy-matching-test" and "index-routes-test".
  scenario("MAT-4 an index route matches only its parent's URL", (env) =>
    expectMatches(
      env,
      [p("/"), p("home", index, p("*")), p("*"), p(":page", index)],
      {
        "/home": ["home > index"],
        "/home/typo": ["home > *", { "*": "typo" }],
        "/hometypo": [":page > index", { page: "hometypo" }],
        "/x/y": ["*", { "*": "x/y" }],
      },
    ),
  ),

  // React Router "layout-routes-test".
  scenario("MAT-5 a pathless layout does not change what wins", (env) =>
    expectMatches(
      env,
      [layout(p("about"), layout(p("deep/:x"))), p(":id"), p("/")],
      {
        "/": ["/"],
        "/about": ["layout > about"],
        "/deep/1": ["layout > layout > deep/:x", { x: "1" }],
        "/other": [":id", { id: "other" }],
      },
    ),
  ),

  scenario("MAT-5 a pathless layout never matches alone", (env) =>
    expectMatches(env, [layout(p("home"))], {
      "/home": ["layout > home"],
      "/": null,
      "/zzz": null,
    }),
  ),

  scenario("MAT-6 tries the next route when the children do not match", (env) =>
    expectMatches(env, [p("/"), p("users/:id", p("edit")), p("users/*")], {
      "/users/1/edit": ["users/:id > edit", { id: "1" }],
      "/users/1/zzz": ["users/*", { "*": "1/zzz" }],
    }),
  ),

  scenario("MAT-7 a layout with a path matches alone", (env) =>
    expectMatches(env, [p("/"), p("dash", p("stats"))], {
      "/dash": ["dash"],
      "/dash/stats": ["dash > stats"],
      "/dash/zzz": null,
    }),
  ),

  scenario("MAT-8 rejects a splat that is not last", async (env) => {
    const thrown = (routes: Routes): string => {
      try {
        new Page(env, routes);
      } catch (error) {
        return (error as Error).message;
      }
      return "";
    };
    for (const routes of [
      [p("a/*/b")],
      [p("x", p("a/*/b"))],
      [p("a/*", p("b"))],
    ]) {
      const message = thrown(routes);
      ok(message.startsWith("[isorouter]"), "an error of the router");
      ok(message.includes("a/*"), "the path in the message");
    }
    equal(thrown([p("a/*"), p("*")]), "");
    return Promise.resolve();
  }),

  // wouter "duplicate names keep the last capture".
  scenario("MAT-9 the last param of a name wins", (env) =>
    expectMatches(
      env,
      [p("/"), p("d/:id/:id"), p("users/:id", p("posts/:id"))],
      {
        "/d/1/2": ["d/:id/:id", { id: "2" }],
        "/users/1/posts/2": ["users/:id > posts/:id", { id: "2" }],
      },
    ),
  ),
];
