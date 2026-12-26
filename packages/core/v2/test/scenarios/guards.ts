import {
  deferred,
  equal,
  history,
  ok,
  open,
  Page,
  path,
  scenario,
  sleep,
} from "./harness";
import type { Routes } from "./harness";

const pages: Routes = [
  { path: "/", component: "Home" },
  { path: "a", component: "A" },
  { path: "b", component: "B" },
  { path: "login", component: "Login" },
];

const chainOfRedirects = (length: number): Routes => [
  ...pages,
  {
    path: "hop/:n",
    component: "End",
    beforeLoad: ({ params }) =>
      Number(params.n) < length ? `/hop/${Number(params.n) + 1}` : undefined,
  },
];

export const guards = [
  scenario(
    "GRD-1 runs guards root to leaf, before loading anything",
    async (env) => {
      const order: string[] = [];
      const log = (name: string) => async () => {
        order.push(`${name} start`);
        await sleep(5);
        order.push(`${name} end`);
      };
      const page = await open(env, [
        ...pages,
        {
          path: "p",
          beforeLoad: log("parent"),
          children: [
            {
              path: "c",
              beforeLoad: log("child"),
              metadata: () => (order.push("metadata"), {}),
              component: env.core.lazy(() => {
                order.push("load");
                return Promise.resolve({ default: "C" });
              }),
            },
          ],
        },
      ]);
      await page.go("/p/c");
      equal(order, [
        "parent start",
        "parent end",
        "child start",
        "child end",
        "load",
        "metadata",
      ]);
    },
  ),

  scenario("GRD-2 undefined and true allow", async (env) => {
    const page = await open(env, [
      ...pages,
      { path: "u", component: "U", beforeLoad: () => undefined },
      { path: "t", component: "T", beforeLoad: () => Promise.resolve(true) },
    ]);
    await page.go("/u");
    equal(page.snapshot.components, ["U"]);
    await page.go("/t");
    equal(page.snapshot.components, ["T"]);
  }),

  scenario("GRD-3 a block keeps the page, status and URL", async (env) => {
    const page = await open(env, [
      ...pages,
      { path: "no", beforeLoad: () => Promise.resolve(false) },
    ]);
    await page.go("/a", { state: 7 });
    const before = page.snapshot;
    page.forget();
    await page.go("/no");
    ok(page.snapshot === before, "the settled snapshot");
    equal(page.statuses, ["navigating", "idle"]);
    equal(path(navigation.currentEntry!.url!), "/a");
    equal(navigation.currentEntry!.getState(), 7);
    if (env.precommit) equal(history(), ["/", "[/a]"]);
    await page.go("/no", { replace: true });
    equal(path(navigation.currentEntry!.url!), "/a", "after a replace");
    equal(navigation.currentEntry!.getState(), 7, "state after a replace");
  }),

  scenario(
    "GRD-3 a block returns to a not-found page and its status",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "no", beforeLoad: () => false },
      ]);
      await page.go("/zzz");
      await page.go("/no");
      equal(page.snapshot.status, "not-found");
      equal(path(page.snapshot.url), "/zzz");
    },
  ),

  scenario(
    "GRD-3 does not run the guards of the page it stays on",
    async (env) => {
      let calls = 0;
      const page = await open(env, [
        { path: "/", component: "Home", beforeLoad: () => void calls++ },
        { path: "no", beforeLoad: () => false },
      ]);
      await page.go("/no");
      equal(calls, 1);
    },
  ),

  scenario("GRD-4 a blocked traversal keeps every entry", async (env) => {
    let allow = true;
    const page = await open(env, [
      ...pages,
      { path: "door", component: "Door", beforeLoad: () => allow },
    ]);
    await page.go("/door");
    await page.go("/a");
    await page.go("/b");
    await page.back();
    allow = false;
    await page.back();
    equal(history(), ["/", "/door", "[/a]", "/b"]);
    equal(page.snapshot.components, ["A"]);
  }),

  scenario(
    "GRD-5 a block on the first load gives status blocked",
    async (env) => {
      let calls = 0;
      const page = new Page(env, [
        ...pages,
        {
          path: "no",
          component: "No",
          beforeLoad: () => {
            calls++;
            return false;
          },
        },
      ]);
      page.router.start();
      await page.settled();
      equal(page.statuses, ["navigating", "blocked"]);
      equal([page.snapshot.components, page.snapshot.metadata], [[], {}]);
      equal(path(page.snapshot.url), "/no");
      equal([calls, page.commits.length, page.errors.length], [1, 1, 0]);
      await page.go("/a");
      equal(page.snapshot.components, ["A"]);
    },
    { at: "/no" },
  ),

  scenario(
    "GRD-6 a block returns to a page that was still loading",
    async (env) => {
      const load = deferred<{ default: string }>();
      const page = await open(env, [
        ...pages,
        { path: "slow", component: env.core.lazy(() => load.promise) },
        { path: "no", beforeLoad: () => sleep(5).then(() => false) },
      ]);
      page.router.navigate("/slow");
      await sleep(20);
      page.router.navigate("/no");
      await sleep(60);
      load.resolve({ default: "Slow" });
      await page.settled();
      equal(page.snapshot.components, ["Slow"]);
      equal(path(page.snapshot.url), "/slow");
      equal(path(navigation.currentEntry!.url!), "/slow");
      equal(page.errors, []);
    },
  ),

  scenario("GRD-6 also when the first page was still loading", async (env) => {
    const load = deferred<{ default: string }>();
    const page = new Page(env, [
      { path: "/", component: env.core.lazy(() => load.promise) },
      { path: "no", beforeLoad: () => false },
    ]);
    page.router.start();
    await sleep(5);
    page.router.navigate("/no");
    await sleep(60);
    load.resolve({ default: "Home" });
    await page.settled();
    equal(page.snapshot.components, ["Home"]);
    equal(path(navigation.currentEntry!.url!), "/");
  }),

  scenario(
    "GRD-7 a string redirects, through the guards of the target",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "admin", component: "Admin", beforeLoad: () => "/middle" },
        { path: "middle", component: "Middle", beforeLoad: () => "/login" },
      ]);
      await page.go("/admin");
      equal(page.snapshot.components, ["Login"]);
      equal(history(), ["/", "[/login]"]);
      equal(page.statuses, ["navigating", "idle"]);
      equal(page.commits.length, 1, "commits");
    },
  ),

  scenario(
    "GRD-7 a redirect to a blocked page keeps the old page",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "go", beforeLoad: () => "/no" },
        { path: "no", beforeLoad: () => false },
      ]);
      await page.go("/go");
      equal(page.snapshot.components, ["Home"]);
      equal(page.snapshot.status, "idle");
      equal(path(navigation.currentEntry!.url!), "/");
    },
    { only: "main" },
  ),

  scenario(
    "GRD-8 relative redirects start from the target URL",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "deep/ok", component: "Ok" },
        { path: "deep/rel", beforeLoad: () => "ok" },
      ]);
      await page.go("/deep/rel");
      equal(path(page.snapshot.url), "/deep/ok");
    },
  ),

  scenario("GRD-9 redirects never leave the origin", async (env) => {
    const targets = [
      "https://other.example/",
      "//other.example/a",
      "/\\other.example",
      "javascript:alert(1)",
      "data:text/html,x",
      "http://[bad",
    ];
    const page = await open(env, [
      ...pages,
      { path: "to/:i", beforeLoad: ({ params }) => targets[Number(params.i)]! },
    ]);
    for (const i of targets.keys()) {
      page.forget();
      await page.go(`/to/${i}`);
      equal(page.snapshot.status, "error", targets[i]);
      equal(path(page.snapshot.url), `/to/${i}`);
      ok(page.snapshot.error instanceof Error, "an error");
      equal(page.errors.length, 1, "errors");
    }
  }),

  scenario("GRD-10 allows 10 redirects", async (env) => {
    const page = await open(env, chainOfRedirects(10));
    await page.go("/hop/0");
    equal(path(page.snapshot.url), "/hop/10");
    equal(page.snapshot.status, "idle");
  }),

  scenario("GRD-10 stops an endless redirect", async (env) => {
    const page = await open(env, chainOfRedirects(Infinity));
    await page.go("/hop/0");
    equal(page.snapshot.status, "error");
    ok(
      (page.snapshot.error as Error).message.startsWith(
        "[isorouter] Too many redirects",
      ),
      "the message",
    );
    await page.go("/hop/0");
    equal(path(page.snapshot.url), "/hop/10", "a new count each time");
    await page.go("/a");
    equal(page.snapshot.components, ["A"]);
  }),

  scenario(
    "GRD-10 stops an endless redirect on the first load",
    async (env) => {
      const page = await open(env, chainOfRedirects(Infinity));
      equal(page.snapshot.status, "error");
      equal(path(page.snapshot.url), "/hop/10");
    },
    { at: "/hop/0" },
  ),

  scenario(
    "GRD-11 a guard that throws gives an error at the target URL",
    async (env) => {
      const failure = new Error("guard");
      const page = await open(env, [
        ...pages,
        {
          path: "bad",
          component: "Bad",
          beforeLoad: () => {
            throw failure;
          },
        },
      ]);
      await page.go("/bad");
      equal(page.snapshot.status, "error");
      ok(page.snapshot.error === failure, "the thrown error");
      equal(page.snapshot.components, []);
      equal(history(), ["/", "[/bad]"]);
      ok(page.errors.length === 1 && page.errors[0] === failure, "one onError");
    },
  ),

  scenario(
    "GRD-12 a superseded guard is aborted and has no effect",
    async (env) => {
      const signals: AbortSignal[] = [];
      const late = deferred<string>();
      const page = await open(env, [
        ...pages,
        {
          path: "late",
          beforeLoad: ({ signal }) => {
            signals.push(signal);
            return late.promise;
          },
        },
        {
          path: "throws",
          beforeLoad: async ({ signal }) => {
            signals.push(signal);
            await sleep(20);
            throw new Error("late");
          },
        },
      ]);
      page.router.navigate("/late");
      await sleep(5);
      page.router.navigate("/throws");
      await sleep(5);
      page.router.navigate("/a");
      ok(
        signals.every((signal) => signal.aborted),
        "aborted signals",
      );
      late.resolve("/login");
      await sleep(40);
      await page.settled();
      equal(page.snapshot.components, ["A"]);
      equal(page.errors, []);
    },
  ),

  scenario("GRD-13 a redirect keeps query, hash and state", async (env) => {
    const page = await open(env, [
      ...pages,
      {
        path: "admin",
        beforeLoad: ({ url }) => `/login?next=${url.pathname}#form`,
      },
    ]);
    await page.go("/admin", { state: { n: 1 } });
    equal(path(page.snapshot.url), "/login?next=/admin#form");
    equal(path(navigation.currentEntry!.url!), "/login?next=/admin#form");
    equal(navigation.currentEntry!.getState(), { n: 1 });
  }),

  scenario("GRD-14 a redirected traversal replaces its entry", async (env) => {
    let member = true;
    const page = await open(env, [
      ...pages,
      {
        path: "club",
        component: "Club",
        beforeLoad: () => (member ? true : "/login"),
      },
    ]);
    await page.go("/club");
    await page.go("/a");
    member = false;
    await page.back();
    equal(page.snapshot.components, ["Login"]);
    equal(history(), ["/", "[/login]", "/a"]);
    equal(page.statuses.at(-1), "idle");
  }),

  scenario("GRD-14 so does a redirected reload", async (env) => {
    let member = true;
    const page = await open(env, [
      ...pages,
      {
        path: "club",
        component: "Club",
        beforeLoad: () => (member ? true : "/login"),
      },
    ]);
    await page.go("/club");
    member = false;
    navigation.reload();
    await page.settled();
    equal(history(), ["/", "[/login]"]);
  }),

  scenario(
    "GRD-15 a redirect of the first load replaces the entry",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "old", beforeLoad: () => "/a" },
      ]);
      equal(page.snapshot.components, ["A"]);
      equal(history(), ["[/a]"]);
    },
    { at: "/old" },
  ),

  scenario(
    "GRD-16 a redirect to the open page adds no entry",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "x", beforeLoad: () => "/" },
      ]);
      await page.go("/x");
      equal(history(), ["[/]"]);
      equal(page.snapshot.components, ["Home"]);
    },
    { only: "main" },
  ),

  scenario(
    "GRD-16 a redirect through the open page keeps its entry",
    async (env) => {
      let member = true;
      const page = await open(env, [
        {
          path: "/",
          component: "Home",
          beforeLoad: () => (member ? true : "/login"),
        },
        { path: "login", component: "Login" },
        { path: "x", beforeLoad: () => "/" },
      ]);
      member = false;
      await page.go("/x");
      equal(page.snapshot.components, ["Login"]);
      equal(history(), ["/", "[/login]"]);
    },
    { only: "main" },
  ),

  scenario(
    "GRD-17 a newer navigation wins over restoring the old page",
    async (env) => {
      const page: Page = await open(env, [
        ...pages,
        {
          path: "no",
          beforeLoad: () => {
            void openBWhileRestoring();
            return false;
          },
        },
      ]);
      const openBWhileRestoring = async () => {
        // Late enough for the router to ask for the old entry, but still before
        // the browser starts that traversal, which takes a new task.
        for (let i = 0; i < 20; i++) await Promise.resolve();
        page.router.navigate("/b");
      };
      await page.go("/no");
      await sleep(50);
      await page.settled();
      equal(page.snapshot.components, ["B"]);
      equal(path(navigation.currentEntry!.url!), "/b");
    },
    { only: "fallback" },
  ),

  scenario("GRD-18 passes the context to a guard", async (env) => {
    const seen: unknown[] = [];
    const page = await open(env, [
      ...pages,
      {
        path: "team/:team",
        beforeLoad: (context) => {
          seen.push([
            context.params,
            path(context.url),
            context.pathname,
            context.signal.aborted,
            context.navigationType,
          ]);
        },
        children: [{ path: ":user", component: "User" }],
      },
    ]);
    await page.go("/team/7/ann?x=1", { replace: true });
    equal(seen, [
      [
        { team: "7", user: "ann" },
        "/team/7/ann?x=1",
        "/team/7/ann",
        false,
        "replace",
      ],
    ]);
  }),
];
