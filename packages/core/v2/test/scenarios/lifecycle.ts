import {
  deferred,
  equal,
  history,
  never,
  ok,
  open,
  Page,
  path,
  scenario,
  sleep,
} from "./harness";
import type { Routes, Snapshot } from "./harness";

const pages: Routes = [
  { path: "/", component: "Home" },
  { path: "a", component: "A" },
  { path: "b", component: "B" },
];

export const lifecycle = [
  scenario(
    "LIF-1 publishes a new object each time, stable in between",
    async (env) => {
      const page = await open(env, pages);
      const home = page.snapshot;
      ok(home === page.snapshot, "a stable snapshot");
      const copy = JSON.stringify(home);
      await page.go("/a");
      ok(new Set([home, ...page.seen]).size === 3, "three different objects");
      equal(JSON.stringify(home), copy, "the old snapshot");
    },
  ),

  scenario("LIF-2 notifies on each publish, not on subscribe", async (env) => {
    const page = await open(env, pages);
    const calls: string[] = [];
    const { subscribe, getSnapshot } = page.router;
    const unsubscribe = subscribe((snapshot: Snapshot) =>
      calls.push(snapshot.status),
    );
    equal(calls, []);
    await page.go("/a");
    equal(calls, ["navigating", "idle"]);
    unsubscribe();
    await page.go("/b");
    equal(calls.length, 2, "calls after unsubscribe");
    equal((getSnapshot() as Snapshot).components, ["B"]);
  }),

  scenario("LIF-3 changes only the status while navigating", async (env) => {
    const page = await open(env, [
      { path: "/", component: "Home", metadata: { title: "Home" } },
      { path: "u/:id", component: "User", beforeLoad: () => sleep(5) },
    ]);
    const home = page.snapshot;
    await page.go("/u/1");
    equal(page.seen[0], { ...home, status: "navigating" });
    equal(page.seen[1]!.params, { id: "1" });
  }),

  scenario(
    "LIF-3 keeps an old error while navigating away from it",
    async (env) => {
      const failure = new Error("no");
      const page = await open(env, [
        ...pages,
        {
          path: "bad",
          beforeLoad: () => {
            throw failure;
          },
        },
      ]);
      await page.go("/bad");
      page.forget();
      await page.go("/a");
      ok(page.seen[0]!.error === failure, "the old error");
      equal(page.snapshot.error, undefined);
    },
  ),

  scenario(
    "LIF-4 LIF-8 a newer navigation replaces an older one",
    async (env) => {
      const slow = deferred();
      const page = await open(env, [
        ...pages,
        { path: "slow", component: "Slow", beforeLoad: () => slow.promise },
      ]);
      page.router.navigate("/slow");
      await sleep(5);
      page.router.navigate("/a");
      slow.resolve();
      await page.settled();
      equal(page.statuses, ["navigating", "idle"]);
      equal(page.snapshot.components, ["A"]);
      equal(page.commits.length, 1, "commits");
      equal(path(navigation.currentEntry!.url!), "/a");
    },
  ),

  scenario(
    "LIF-8 only the last navigation of a burst is shown",
    async (env) => {
      const page = await open(env, pages);
      page.router.navigate("/a");
      page.router.navigate("/b");
      page.router.navigate("/a?last");
      await page.settled();
      equal(page.statuses, ["navigating", "idle"]);
      equal(path(page.snapshot.url), "/a?last");
    },
  ),

  scenario(
    "LIF-8 going back while a page loads shows the old page",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "slow", component: env.core.lazy(() => never()) },
      ]);
      await page.go("/a");
      page.router.navigate("/slow");
      await sleep(20);
      await page.back();
      equal(page.snapshot.components, ["A"]);
      equal(page.snapshot.status, "idle");
      equal(page.errors, []);
    },
  ),

  scenario(
    "LIF-5 onCommit runs once per result, after subscribers",
    async (env) => {
      const order: string[] = [];
      const page = await open(
        env,
        [
          ...pages,
          { path: "no", beforeLoad: () => false },
          { path: "to-b", beforeLoad: () => "/b" },
        ],
        { onCommit: (s) => order.push(`commit ${s.status} ${path(s.url)}`) },
      );
      page.router.subscribe((s: Snapshot) => order.push(s.status));
      order.length = 0;
      await page.go("/a");
      equal(order, ["navigating", "idle", "commit idle /a"]);
      order.length = 0;
      await page.go("/no");
      equal(order, ["navigating", "idle"], "blocked");
      order.length = 0;
      await page.go("/to-b");
      equal(
        order.filter((o) => o.startsWith("commit")),
        ["commit idle /b"],
      );
      order.length = 0;
      await page.go("/zzz");
      equal(order, ["navigating", "not-found", "commit not-found /zzz"]);
    },
  ),

  scenario("LIF-6 onCommit that throws gives an error once", async (env) => {
    const failure = new Error("commit");
    const errors: unknown[] = [];
    let calls = 0;
    const page = await open(env, pages, {
      onCommit: (snapshot) => {
        if (snapshot.url.pathname === "/") return;
        calls++;
        throw failure;
      },
      onError: (error) => errors.push(error),
    });
    await page.go("/a");
    equal(page.snapshot.status, "error");
    ok(page.snapshot.error === failure, "the thrown error");
    equal(path(page.snapshot.url), "/a");
    equal([calls, errors.length], [1, 1], "calls of onCommit, onError");
  }),

  scenario(
    "LIF-6 keeps the original error when onCommit throws too",
    async (env) => {
      const [first, second] = [new Error("guard"), new Error("commit")];
      const errors: unknown[] = [];
      const page = await open(
        env,
        [
          { path: "/" },
          { path: "bad", beforeLoad: () => Promise.reject(first) },
        ],
        {
          onCommit: (snapshot) => {
            if (snapshot.status === "error") throw second;
          },
          onError: (error) => errors.push(error),
        },
      );
      await page.go("/bad");
      ok(page.snapshot.error === first, "the original error");
      equal(errors, [second, first]);
    },
  ),

  scenario(
    "LIF-7 a listener that throws does not affect the others",
    async (env) => {
      const page = new Page(env, pages);
      const failure = new Error("listener");
      const calls: string[] = [];
      page.router.subscribe(() => {
        throw failure;
      });
      page.router.subscribe((s: Snapshot) => calls.push(s.status));
      await page.start();
      calls.length = 0;
      await page.go("/a");
      equal(calls, ["navigating", "idle"]);
      equal(page.snapshot.status, "idle");
      ok(page.errors[0] === failure, "the error in onError");
    },
  ),

  scenario("LIF-9 start() twice loads once", async (env) => {
    let guards = 0;
    const page = new Page(env, [
      { path: "/", beforeLoad: () => void guards++ },
    ]);
    page.router.start();
    page.router.start();
    await page.settled();
    equal([guards, page.commits.length], [1, 1]);
  }),

  scenario(
    "LIF-9 start() after stop() loads the current URL again",
    async (env) => {
      let allow = true;
      const page = await open(env, [
        ...pages,
        { path: "door", component: "Door", beforeLoad: () => allow },
      ]);
      await page.go("/door");
      page.router.stop();
      allow = false;
      page.forget();
      await page.start();
      equal(page.snapshot.status, "blocked");
      equal(page.snapshot.components, []);
      equal(path(page.snapshot.url), "/door");
    },
  ),

  scenario(
    "LIF-10 stop() during a navigation returns to the last page",
    async (env) => {
      let signal: AbortSignal | undefined;
      const page = await open(env, [
        ...pages,
        {
          path: "slow",
          beforeLoad: (context) => {
            signal = context.signal;
            return never();
          },
        },
      ]);
      const home = page.snapshot;
      page.router.navigate("/slow");
      await sleep(5);
      page.router.stop();
      ok(page.snapshot === home, "the settled snapshot");
      ok(signal?.aborted, "an aborted guard");
      await sleep(20);
      equal(page.statuses, ["navigating", "idle"]);
      equal(page.errors, []);
    },
  ),

  scenario(
    "LIF-10 stop() leaves later navigations to the browser",
    async (env) => {
      const page = await open(env, pages);
      page.router.stop();
      page.router.stop();
      navigation.addEventListener("navigate", (event) =>
        event.preventDefault(),
      );
      page.router.navigate("/a");
      await sleep(20);
      equal(page.statuses, []);
    },
  ),

  scenario(
    "LIF-12 the first start reports how the document was reached",
    async (env) => {
      const types: string[] = [];
      const page = await open(env, [
        {
          path: "/",
          beforeLoad: (context) => void types.push(context.navigationType),
        },
      ]);
      page.router.stop();
      await page.start();
      equal(types, [
        navigation.activation?.navigationType ?? "reload",
        "reload",
      ]);
    },
  ),

  scenario("LIF-13 a listener may navigate", async (env) => {
    const page = await open(env, pages);
    const unsubscribe = page.router.subscribe((s: Snapshot) => {
      if (s.status !== "idle") return;
      unsubscribe();
      page.router.navigate("/b");
    });
    await page.go("/a");
    equal(page.snapshot.components, ["B"]);
    equal(page.snapshot.status, "idle");
    equal(history().at(-1), "[/b]");
    equal(page.errors, []);
  }),

  scenario(
    "LIF-13 a listener may navigate as soon as a navigation starts",
    async (env) => {
      const page = await open(env, pages);
      const unsubscribe = page.router.subscribe(() => {
        unsubscribe();
        page.router.navigate("/b");
      });
      await page.go("/a");
      equal(page.snapshot.components, ["B"]);
      equal(history(), ["/", "[/b]"]);
      equal([page.statuses, page.errors], [["navigating", "idle"], []]);
    },
  ),

  scenario("LIF-13 also while the router starts", async (env) => {
    let guards = 0;
    const page = new Page(env, [
      { path: "/", beforeLoad: () => void guards++ },
      { path: "b", component: "B" },
    ]);
    const unsubscribe = page.router.subscribe(() => {
      unsubscribe();
      page.router.navigate("/b");
    });
    await page.start();
    equal([page.snapshot.components, guards], [["B"], 0]);
  }),

  scenario(
    "LIF-13 a listener may change the hash while the router restarts",
    async (env) => {
      const page = await open(env, pages);
      page.router.stop();
      const unsubscribe = page.router.subscribe(() => {
        unsubscribe();
        env.click("#x");
      });
      await page.start();
      equal([page.snapshot.status, path(page.snapshot.url)], ["idle", "/#x"]);
    },
  ),

  scenario(
    "LIF-13 a guard of start() may navigate when it is aborted",
    async (env) => {
      let first = true;
      let guards = 0;
      const page: Page = new Page(env, [
        {
          path: "/",
          beforeLoad: ({ signal }) => {
            if (!first) return;
            first = false;
            signal.addEventListener("abort", () => page.router.navigate("/b"));
            return never();
          },
        },
        { path: "a", component: "A" },
        { path: "b", component: "B", beforeLoad: () => void guards++ },
      ]);
      page.router.start();
      await sleep(10);
      await page.go("/a");
      equal([page.snapshot.components, guards], [["B"], 1]);
      equal(history(), ["/", "[/b]"]);
    },
  ),
];
