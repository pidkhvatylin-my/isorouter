import { deferred, equal, ok, open, path, scenario, sleep } from "./harness";
import type { Env, Routes } from "./harness";

const chunk = (component: string, ms = 0) =>
  sleep(ms).then(() => ({ default: component }));

const home: Routes[number] = { path: "/", component: "Home" };

/** Component names of every snapshot that differs from the one before. */
const views = (seen: readonly { components: string[] }[]) =>
  seen
    .map((snapshot) => snapshot.components.join(" > "))
    .filter((view, i, all) => view !== all[i - 1]);

const failing = (env: Env) =>
  env.core.lazy<string>(() => Promise.reject(new Error("chunk")));

export const screens = [
  // Vue Router "lazyLoading": caching.
  scenario("SCR-1 SCR-2 loads a component on first use, once", async (env) => {
    let loads = 0;
    const page = await open(env, [
      home,
      {
        path: "a",
        component: env.core.lazy(() => {
          loads++;
          return chunk("A", 20);
        }),
      },
    ]);
    equal(loads, 0);
    page.router.navigate("/a");
    await sleep(5);
    page.router.navigate("/a?again");
    await page.settled();
    await page.go("/");
    await page.go("/a");
    equal(page.snapshot.components, ["A"]);
    equal(loads, 1);
  }),

  // TanStack Router "chunk-failure-lifecycle".
  scenario("SCR-3 tries a failed load again", async (env) => {
    let loads = 0;
    const page = await open(env, [
      home,
      {
        path: "a",
        component: env.core.lazy(() => {
          if (++loads === 1) throw new Error("offline");
          return chunk("A");
        }),
      },
    ]);
    await page.go("/a");
    equal(page.snapshot.status, "error");
    equal((page.snapshot.error as Error).message, "offline");
    navigation.reload();
    await page.settled();
    equal([page.snapshot.status, page.snapshot.components], ["idle", ["A"]]);
  }),

  scenario(
    "SCR-4 a module without a default export is an error",
    async (env) => {
      const page = await open(env, [
        home,
        {
          path: "a",
          component: env.core.lazy(() =>
            Promise.resolve({} as { default: string }),
          ),
        },
      ]);
      await page.go("/a");
      equal(page.snapshot.status, "error");
      ok(
        /^\[isorouter\].*default/.test((page.snapshot.error as Error).message),
        "the message",
      );
    },
  ),

  scenario(
    "SCR-5 loads a chain in parallel and leaves gaps out",
    async (env) => {
      const started: string[] = [];
      const load = (name: string) =>
        env.core.lazy(() => {
          started.push(name);
          return chunk(name, 10);
        });
      const page = await open(env, [
        home,
        {
          path: "x",
          component: load("X"),
          children: [
            { path: "y", children: [{ path: "z", component: load("Z") }] },
          ],
        },
      ]);
      page.router.navigate("/x/y/z");
      await sleep(8);
      equal(started, ["X", "Z"]);
      await page.settled();
      equal(page.snapshot.components, ["X", "Z"]);
    },
  ),

  scenario("SCR-6 keeps the old page without a loading screen", async (env) => {
    const page = await open(env, [
      home,
      { path: "a", component: env.core.lazy(() => chunk("A", 10)) },
    ]);
    page.router.navigate("/a");
    await sleep(8);
    equal([page.snapshot.components, path(page.snapshot.url)], [["Home"], "/"]);
    await page.settled();
    equal(page.statuses, ["navigating", "idle"]);
  }),

  scenario(
    "SCR-7 SCR-13 shows the nearest loading screen below its layout",
    async (env) => {
      const guard = deferred();
      const page = await open(env, [
        home,
        {
          path: "dash/:team",
          component: "Dash",
          loading: "Spinner",
          children: [
            {
              path: "stats",
              beforeLoad: () => guard.promise,
              component: env.core.lazy(() => chunk("Stats", 10)),
            },
          ],
        },
      ]);
      page.router.navigate("/dash/7/stats");
      await sleep(10);
      equal(page.snapshot.components, ["Home"], "while the guard runs");
      guard.resolve();
      await page.settled();
      equal(page.statuses, ["navigating", "navigating", "idle"]);
      const loading = page.seen[1]!;
      equal(loading.components, ["Dash", "Spinner"]);
      equal(
        [loading.params, path(loading.url)],
        [{ team: "7" }, "/dash/7/stats"],
      );
      equal(page.snapshot.components, ["Dash", "Stats"]);
      equal(page.commits.length, 1, "commits");
      await page.go("/");
      page.forget();
      await page.go("/dash/7/stats");
      equal(page.statuses, ["navigating", "idle"], "once loaded");
    },
  ),

  scenario(
    "SCR-8 a layout that loads is replaced by its own screen",
    async (env) => {
      const page = await open(env, [
        home,
        {
          component: "App",
          loading: "AppSpinner",
          children: [
            {
              path: "dash",
              component: env.core.lazy(() => chunk("Dash", 5)),
              loading: "DashSpinner",
              children: [{ path: "stats", component: "Stats" }],
            },
          ],
        },
      ]);
      await page.go("/dash/stats");
      equal(views(page.seen), [
        "Home",
        "App > DashSpinner",
        "App > Dash > Stats",
      ]);
    },
  ),

  // React Router "lazy-test", Angular "navigation_errors".
  scenario("SCR-9 shows the nearest error screen", async (env) => {
    const page = await open(env, [
      home,
      {
        path: "dash/:team",
        component: "Dash",
        error: "Oops",
        beforeLoad: ({ url }) => {
          if (url.search) throw new Error("layout guard");
        },
        children: [
          { path: "chunk", component: failing(env) },
          {
            path: "guard",
            beforeLoad: () => Promise.reject(new Error("guard")),
          },
          {
            path: "meta",
            metadata: () => {
              throw new Error("metadata");
            },
          },
          { path: "own", component: failing(env), error: "OwnOops" },
        ],
      },
    ]);
    const check = async (
      url: string,
      components: string[],
      message: string,
    ) => {
      page.forget();
      await page.go(url);
      const { snapshot } = page;
      equal([snapshot.status, snapshot.components], ["error", components], url);
      equal(
        [(snapshot.error as Error).message, snapshot.params],
        [message, { team: "7" }],
      );
      equal([page.errors.length, page.commits.length], [1, 1]);
      equal(snapshot.metadata, {});
    };
    await check("/dash/7/chunk", ["Dash", "Oops"], "chunk");
    await check("/dash/7/guard", ["Dash", "Oops"], "guard");
    await check("/dash/7/meta", ["Dash", "Oops"], "metadata");
    await check("/dash/7/own", ["Dash", "OwnOops"], "chunk");
    await check("/dash/7/meta?x", ["Oops"], "layout guard");
  }),

  scenario(
    "SCR-9 places the screen by the component that failed",
    async (env) => {
      const page = await open(env, [
        home,
        {
          path: "dash",
          component: env.core.lazy(() => chunk("Dash", 10)),
          error: "Oops",
          children: [{ path: "x", component: failing(env) }],
        },
      ]);
      await page.go("/dash/x");
      equal(page.snapshot.components, ["Dash", "Oops"]);
    },
  ),

  // TanStack Router "boundary-component-chunk".
  scenario(
    "SCR-10 goes one level up if a layout cannot be loaded",
    async (env) => {
      const page = await open(env, [
        home,
        {
          component: env.core.lazy(() => chunk("App")),
          error: "AppOops",
          children: [
            {
              path: "dash",
              component: failing(env),
              children: [
                {
                  path: "x",
                  component: "X",
                  error: "XOops",
                  beforeLoad: () => {
                    throw new Error("guard");
                  },
                },
              ],
            },
          ],
        },
      ]);
      await page.go("/dash/x");
      equal(page.snapshot.components, ["App", "AppOops"]);
      equal((page.snapshot.error as Error).message, "guard");
      equal(page.errors.length, 1, "errors");
    },
  ),

  // TanStack Router "issue-6351-fuzzy-notfound-layout".
  scenario(
    "SCR-11 MAT-11 shows the deepest fitting notFound screen",
    async (env) => {
      const calls: string[] = [];
      const page = await open(env, [
        home,
        {
          component: "App",
          notFound: "AppMissing",
          beforeLoad: () => void calls.push("app"),
          children: [
            {
              path: "dash/:team",
              component: env.core.lazy(() => chunk("Dash")),
              notFound: "DashMissing",
              beforeLoad: () => void calls.push("dash"),
              children: [
                { path: "stats", component: "Stats" },
                {
                  path: "reports",
                  beforeLoad: () => void calls.push("reports"),
                  children: [{ path: "x" }],
                },
              ],
            },
            { path: "leaf", component: "Leaf", notFound: "LeafMissing" },
          ],
        },
        { path: "dash/7/real", component: "Real" },
      ]);
      const check = async (
        url: string,
        components: string[],
        guards: string[],
      ) => {
        calls.length = 0;
        page.forget();
        await page.go(url);
        equal(
          [page.snapshot.status, page.snapshot.components],
          ["not-found", components],
          url,
        );
        equal(calls, guards, `guards of ${url}`);
        equal([page.errors, page.commits.length], [[], 1]);
      };
      await check(
        "/dash/7/zzz",
        ["App", "Dash", "DashMissing"],
        ["app", "dash"],
      );
      equal(page.snapshot.params, { team: "7" });
      await check(
        "/dash/7/reports/zzz",
        ["App", "Dash", "DashMissing"],
        ["app", "dash"],
      );
      await check("/leaf/zzz", ["App", "AppMissing"], ["app"]);
      await check("/zzz", ["App", "AppMissing"], ["app"]);
      await page.go("/dash/7/real");
      equal(page.snapshot.components, ["Real"]);
    },
  ),

  scenario("SCR-11 a guard may redirect an unknown URL", async (env) => {
    const page = await open(env, [
      home,
      {
        path: "dash",
        notFound: "Missing",
        beforeLoad: () => "/",
        children: [{ path: "x" }],
      },
    ]);
    await page.go("/dash/zzz");
    equal([page.snapshot.status, page.snapshot.components], ["idle", ["Home"]]);
  }),

  scenario(
    "SCR-12 publishes no components without a fitting screen",
    async (env) => {
      let guards = 0;
      const page = await open(env, [
        home,
        {
          path: "dash/:id",
          component: "Dash",
          beforeLoad: () => void guards++,
          children: [{ path: "x", component: failing(env) }],
        },
      ]);
      await page.go("/dash/1/zzz");
      const { components, params, metadata, status, error } = page.snapshot;
      equal(
        [components, params, metadata, status, error],
        [[], {}, {}, "not-found", undefined],
      );
      equal([path(page.snapshot.url), guards], ["/dash/1/zzz", 0]);
      await page.go("/dash/1/x");
      equal([page.snapshot.components, page.snapshot.params], [[], {}]);
      equal(page.snapshot.status, "error");
    },
  ),

  scenario("SCR-14 merges metadata root to leaf", async (env) => {
    const metadata = (value: object) => value;
    const page = await open(env, [
      home,
      {
        metadata: metadata({ title: "App", robots: "all", og: { a: 1 } }),
        children: [
          {
            path: "a/:id",
            component: "A",
            metadata: ({ params }) =>
              metadata({ title: `A ${params.id}`, og: { b: 2 } }),
            children: [{ path: "b" }],
          },
        ],
      },
    ]);
    await page.go("/a/7/b");
    equal(page.snapshot.metadata, {
      title: "A 7",
      robots: "all",
      og: { b: 2 },
    });
    equal(page.seen[0]!.metadata, {}, "while navigating");
    await page.go("/zzz");
    equal(page.snapshot.metadata, {});
    ok(Object.isFrozen(page.snapshot.metadata), "a frozen empty object");
  }),

  scenario(
    "SCR-15 metadata functions run only for a shown page",
    async (env) => {
      const calls: unknown[] = [];
      let result: boolean | string = false;
      const page = await open(env, [
        home,
        {
          path: "a/:id",
          beforeLoad: () => result,
          metadata: (context) => {
            calls.push([
              Object.keys(context).sort(),
              context.params,
              path(context.url),
              context.pathname,
            ]);
            return {};
          },
        },
      ]);
      await page.go("/a/1");
      result = "/";
      await page.go("/a/1");
      equal(calls, []);
      result = true;
      await page.go("/a/1?q");
      equal(calls, [
        [["params", "pathname", "url"], { id: "1" }, "/a/1?q", "/a/1"],
      ]);
    },
  ),

  scenario(
    "SCR-15 not for a page that was left while it loaded",
    async (env) => {
      const load = deferred<{ default: string }>();
      let calls = 0;
      const page = await open(env, [
        home,
        {
          path: "a",
          component: env.core.lazy(() => load.promise),
          metadata: () => (calls++, {}),
        },
      ]);
      page.router.navigate("/a");
      await sleep(10);
      page.router.navigate("/");
      load.resolve({ default: "A" });
      await page.settled();
      equal([page.snapshot.components, calls], [["Home"], 0]);
    },
  ),

  scenario("SCR-16 rejects metadata that is not an object", async (env) => {
    const values: (() => unknown)[] = [
      () => Promise.resolve({}),
      () => Promise.reject(new Error("later")),
      () => [],
      () => "title",
      () => 7,
      () => null,
      () => undefined,
    ];
    const page = await open(env, [
      home,
      {
        path: "m/:i",
        metadata: ({ params }) => values[Number(params.i)]!() as object,
      },
    ]);
    const statuses: string[] = [];
    for (const i of values.keys()) {
      await page.go(`/m/${i}`);
      statuses.push(page.snapshot.status);
      if (page.snapshot.status === "error")
        ok(page.snapshot.error instanceof TypeError, `a TypeError for ${i}`);
    }
    equal(statuses, [
      "error",
      "error",
      "error",
      "error",
      "error",
      "idle",
      "idle",
    ]);
  }),

  // Vue Router "handles a lazy load failure of a cancelled navigation".
  scenario("SCR-17 ignores a load of a superseded navigation", async (env) => {
    const load = deferred<{ default: string }>();
    const page = await open(env, [
      home,
      { path: "a", component: env.core.lazy(() => load.promise) },
      { path: "b", component: "B" },
    ]);
    page.router.navigate("/a");
    await sleep(10);
    page.router.navigate("/b");
    await page.settled();
    load.reject(new Error("late"));
    await sleep(20);
    equal([page.snapshot.components, page.errors], [["B"], []]);
    equal(page.statuses, ["navigating", "idle"]);
  }),
];
