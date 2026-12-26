import {
  deferred,
  equal,
  history,
  never,
  ok,
  open,
  path,
  scenario,
  sleep,
} from "./harness";
import type { Env, Routes } from "./harness";

const pages: Routes = [
  { path: "/", component: "Home" },
  { path: "a", component: "A" },
  { path: "b", component: "B" },
];

/** `/slow` waits for its component; `load.resolve` finishes it. */
function withSlow(env: Env) {
  const load = deferred<{ default: string }>();
  const routes: Routes = [
    ...pages,
    { path: "slow", component: env.core.lazy(() => load.promise) },
  ];
  return { load, routes };
}

/** Runs after the router's listener, so real page loads never happen. */
const cancelLater = () =>
  navigation.addEventListener("navigate", (event) => event.preventDefault());

export const interception = [
  scenario(
    "INT-1 intercepts links, pushState, reloads and traversals",
    async (env) => {
      const types: string[] = [];
      const page = await open(env, [
        {
          beforeLoad: (context) => void types.push(context.navigationType),
          children: pages,
        },
      ]);
      types.length = 0;
      env.click("/a");
      await page.settled();
      equal(page.snapshot.components, ["A"]);
      env.setHistory("push", "/b");
      await page.settled();
      equal(page.snapshot.components, ["B"]);
      navigation.reload();
      await page.settled();
      await page.back();
      equal(page.snapshot.components, ["A"]);
      equal(types, ["push", "push", "reload", "traverse"]);
      equal(history(), ["/", "[/a]", "/b"]);
    },
  ),

  scenario(
    "INT-2 leaves cross-origin, download and POST navigations alone",
    async (env) => {
      const page = await open(env, pages);
      cancelLater();
      env.click("https://other.example/a");
      env.click("/a", { download: true });
      env.click("/a", { post: true });
      await sleep(20);
      equal(page.statuses, []);
    },
  ),

  scenario("INT-2 ignores an event that is already cancelled", async (env) => {
    navigation.addEventListener("navigate", (event) => event.preventDefault());
    const page = await open(env, pages);
    page.router.navigate("/a");
    await sleep(20);
    equal(page.statuses, []);
    equal(history(), ["[/]"]);
  }),

  scenario("INT-3 a hash change only updates the URL", async (env) => {
    let guards = 0;
    const page = await open(env, [
      { path: "/", beforeLoad: () => void guards++ },
    ]);
    env.click("#x");
    await page.settled();
    equal([page.statuses, path(page.snapshot.url)], [["idle"], "/#x"]);
    env.click("#x");
    await page.settled();
    await page.back();
    equal(path(page.snapshot.url), "/");
    equal(guards, 1, "guard calls");
    ok(!page.statuses.includes("navigating"), "no navigating status");
    equal(page.commits, []);
  }),

  scenario(
    "INT-3 same-page replaceState and pushState run no guards",
    async (env) => {
      let guards = 0;
      const page = await open(env, [
        { path: "/", beforeLoad: () => void guards++ },
      ]);
      env.setHistory("replace", "/");
      env.setHistory("push", "/#y");
      await page.settled();
      equal(guards, 1, "guard calls");
      equal(path(page.snapshot.url), "/#y");
    },
  ),

  scenario(
    "INT-3 a cancelled hash change does not update the URL",
    async (env) => {
      const { load, routes } = withSlow(env);
      const page = await open(env, routes);
      navigation.addEventListener(
        "navigate",
        (event) => event.preventDefault(),
        {
          once: true,
        },
      );
      env.click("#x");
      await sleep(20);
      equal(path(page.snapshot.url), "/");
      page.router.navigate("/slow");
      await sleep(20);
      equal(path(page.snapshot.url), "/", "while another page loads");
      load.resolve({ default: "Slow" });
      await page.settled();
    },
  ),

  scenario(
    "INT-4 a hash change does not lose a page that is loading",
    async (env) => {
      const { load, routes } = withSlow(env);
      const page = await open(env, routes);
      page.router.navigate("/slow");
      await sleep(20);
      env.click("#x");
      await sleep(20);
      load.resolve({ default: "Slow" });
      await page.settled();
      equal(page.snapshot.components, ["Slow"]);
      equal(path(page.snapshot.url), "/slow#x");
      equal(page.errors, []);
    },
  ),

  scenario(
    "INT-4 a hash change on the old page drops a navigation that waits for a guard",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "wait", beforeLoad: never },
      ]);
      page.router.navigate("/wait");
      await sleep(5);
      env.click("#x");
      await page.settled();
      equal(page.snapshot.components, ["Home"]);
      equal(path(page.snapshot.url), "/#x");
      equal(history(), ["/", "[/#x]"]);
    },
    { only: "main" },
  ),

  scenario(
    "INT-5 the URL changes only after the guards",
    async (env) => {
      const gate = deferred();
      const page = await open(env, [
        ...pages,
        { path: "gate", component: "Gate", beforeLoad: () => gate.promise },
      ]);
      page.router.navigate("/gate");
      await sleep(10);
      equal(history(), ["[/]"]);
      equal(page.snapshot.status, "navigating");
      gate.resolve();
      await page.settled();
      equal(history(), ["/", "[/gate]"]);
    },
    { only: "main" },
  ),

  scenario(
    "INT-6 Stop before the commit keeps the page",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "wait", beforeLoad: never },
      ]);
      const home = page.snapshot;
      page.router.navigate("/wait");
      await sleep(5);
      env.stop();
      await page.settled();
      ok(page.snapshot === home, "the settled snapshot");
      equal(history(), ["[/]"]);
      equal([page.commits, page.errors], [[], []]);
    },
    { only: "main" },
  ),

  scenario("INT-7 Stop after the commit gives an error", async (env) => {
    const { load, routes } = withSlow(env);
    const page = await open(env, routes);
    page.router.navigate("/slow");
    await sleep(20);
    env.stop();
    await page.settled();
    equal(page.snapshot.status, "error");
    equal((page.snapshot.error as DOMException).name, "AbortError");
    equal(path(page.snapshot.url), "/slow");
    load.resolve({ default: "Slow" });
    await sleep(20);
    equal(page.statuses, ["navigating", "error"]);
  }),

  scenario(
    "INT-8 a navigation cancelled by another listener changes nothing",
    async (env) => {
      const page = await open(env, pages);
      const home = page.snapshot;
      cancelLater();
      page.router.navigate("/a");
      await page.settled();
      ok(page.snapshot === home, "the settled snapshot");
      equal(history(), ["[/]"]);
      equal([page.commits, page.errors], [[], []]);
    },
  ),

  scenario(
    "INT-9 a download does not lose a page that is loading",
    async (env) => {
      const { load, routes } = withSlow(env);
      const page = await open(env, routes);
      page.router.navigate("/slow");
      await sleep(20);
      env.click("/file.txt", { download: true });
      await sleep(20);
      load.resolve({ default: "Slow" });
      await page.settled();
      equal(page.snapshot.components, ["Slow"]);
      equal(page.snapshot.status, "idle");
      equal(page.errors, []);
    },
  ),

  scenario(
    "INT-10 opening the current URL or reloading runs it again",
    async (env) => {
      const types: string[] = [];
      const page = await open(env, [
        {
          path: "/",
          beforeLoad: (context) => void types.push(context.navigationType),
        },
      ]);
      types.length = 0;
      await page.go("/");
      env.click("/");
      await page.settled();
      navigation.reload();
      await page.settled();
      equal(types, ["replace", "replace", "reload"]);
      equal(page.commits.length, 3, "commits");
      equal(history(), ["[/]"]);
    },
  ),

  scenario(
    "INT-11 a blocked navigation rejects only for its caller",
    async (env) => {
      const page = await open(env, [
        ...pages,
        { path: "no", beforeLoad: () => false },
      ]);
      // The runners fail on an unhandled rejection.
      page.router.navigate("/no");
      await page.settled();
      const name = await page.router
        .navigate("/no")
        .finished!.then(() => "fulfilled")
        .catch((error: unknown) => (error as Error).name);
      equal(name, "AbortError");
      await page.settled();
    },
  ),

  scenario("INT-12 navigate passes state and replace on", async (env) => {
    const page = await open(env, pages);
    await page.go("/a", { state: { from: "home" } });
    equal(navigation.currentEntry!.getState(), { from: "home" });
    await page.go("/b", { replace: true });
    equal(history(), ["/", "[/b]"]);
    page.router.forward();
    await page.settled();
    equal(page.snapshot.components, ["B"]);
    await page.back();
    equal(page.snapshot.components, ["Home"]);
    page.router.back();
    await page.settled();
    equal(history(), ["[/]", "/b"]);
  }),

  scenario("INT-13 isActive compares whole segments", async (env) => {
    const page = await open(env, [{ path: "*" }]);
    await page.go("/concerts/kyiv?x=1#h");
    const { router } = page;
    const active = (href: string, exact = false) =>
      router.isActive(href, { exact });
    equal(
      [
        active("/concerts"),
        active("/concerts/"),
        active("/concerts/kyiv?other"),
        active("/concerts", true),
        active("/concerts/kyiv/", true),
        active("/con"),
        active("/"),
      ],
      [true, true, true, false, true, false, false],
    );
    await page.go("/caf%C3%A9/%41");
    equal([active("/café"), active("/café/A", true)], [true, true], "decoded");
    await page.go("/");
    equal([active("/"), active("/concerts")], [true, false]);
  }),

  scenario(
    "INT-14 finished fulfils when the page is published",
    async (env) => {
      const { load, routes } = withSlow(env);
      const page = await open(env, routes);
      let done = false;
      const finished = page.router.navigate("/slow").finished!.then(() => {
        done = true;
      });
      await sleep(20);
      equal(done, false);
      load.resolve({ default: "Slow" });
      await finished;
      equal(page.snapshot.components, ["Slow"]);
      await page.router.navigate("/zzz").finished;
      equal(page.snapshot.status, "not-found");
    },
  ),
];
