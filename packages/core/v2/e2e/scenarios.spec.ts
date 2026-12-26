import { expect, test as base } from "@playwright/test";
import { scenarios } from "../test/scenarios";

export type Engine = "main" | "fallback" | "polyfill";

const test = base.extend<{ engine: Engine }>({
  engine: ["main", { option: true }],
});

/**
 * Where `@virtualstate/navigation` itself differs from browsers: links, forms and
 * reloads load the page again, `info` is lost on traversals (so restoring a page
 * after a block runs its guards again), every navigation claims to stay in the same
 * document, and hash changes, downloads and Stop are not reported. Each entry must
 * fail, so an entry that a new polyfill version fixes is noticed.
 */
const POLYFILL_GAPS = new Set([
  "GRD-14 a redirected traversal replaces its entry",
  "GRD-14 so does a redirected reload",
  "GRD-3 a block keeps the page, status and URL",
  "GRD-3 does not run the guards of the page it stays on",
  "LIF-13 a listener may change the hash while the router restarts",
  "INT-1 intercepts links, pushState, reloads and traversals",
  "INT-10 opening the current URL or reloading runs it again",
  "INT-12 navigate passes state and replace on",
  "INT-2 ignores an event that is already cancelled",
  "INT-2 leaves cross-origin, download and POST navigations alone",
  "INT-3 a hash change only updates the URL",
  "INT-3 same-page replaceState and pushState run no guards",
  "INT-4 a hash change does not lose a page that is loading",
  "INT-7 Stop after the commit gives an error",
  "INT-8 a navigation cancelled by another listener changes nothing",
  "INT-9 a download does not lose a page that is loading",
  "LIF-5 onCommit runs once per result, after subscribers",
  "SCR-3 tries a failed load again",
]);

for (const { name, at, only } of scenarios) {
  test(name, async ({ page, engine }) => {
    const path = engine === "main" ? "main" : "fallback";
    test.skip(only !== undefined && only !== path, `only on the ${only} path`);
    test.fail(engine === "polyfill" && POLYFILL_GAPS.has(name));
    await page.addInitScript((hidden) => {
      for (const key of hidden)
        if (key === "navigation")
          Object.defineProperty(window, key, {
            value: undefined,
            configurable: true,
          });
        else Reflect.deleteProperty(window, key);
    }, HIDDEN[engine]);
    await page.goto(at);
    await page.waitForFunction(() => "runScenario" in window);
    await page.evaluate((id) => window.runScenario(id), name);
  });
}

/** What to remove from the browser to imitate an older one. */
const HIDDEN: Record<Engine, string[]> = {
  main: [],
  fallback: ["NavigationPrecommitController"],
  polyfill: ["NavigationPrecommitController", "navigation"],
};

test("INT-15 scrolls to the top after the page has changed", async ({
  page,
  engine,
}) => {
  test.skip(engine === "polyfill", "the polyfill does not scroll");
  await page.goto("/");
  await page.waitForFunction(() => "runScenario" in window);
  const positions = await page.evaluate(async () => {
    document.body.style.height = "5000px";
    const router = window.core.createCoreRouter([{ path: "*" }]);
    router.start();
    scrollTo(0, 1000);
    await router.navigate("/next").finished;
    await new Promise(requestAnimationFrame);
    return [scrollY, location.pathname];
  });
  expect(positions).toEqual([0, "/next"]);
});
