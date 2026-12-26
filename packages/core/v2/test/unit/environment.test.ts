/** What only the fake can show: missing APIs and events a script cannot make. */
import { createCoreRouter, isLazy, lazy } from "#router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeNavigation } from "../fake-navigation";

const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

let fake: FakeNavigation;
beforeEach(() => {
  fake = new FakeNavigation("http://localhost/", { precommit: true });
  vi.stubGlobal("navigation", fake);
  vi.stubGlobal("NavigationPrecommitController", class {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test("LIF-11 does nothing without the Navigation API", () => {
  vi.stubGlobal("navigation", undefined);
  const router = createCoreRouter([{ path: "/" }]);
  const listener = vi.fn();
  router.subscribe(listener);
  router.start();
  router.stop();
  router.back();
  router.forward();
  expect(listener).not.toHaveBeenCalled();
  expect(router.getSnapshot().url.href).toBe("http://localhost/");
  expect(() => router.navigate("/")).toThrow(/^\[isorouter\]/);
});

test("LIF-11 can start after a polyfill was installed", async () => {
  vi.stubGlobal("navigation", undefined);
  const router = createCoreRouter([{ path: "/", component: "Home" }]);
  router.start();
  vi.stubGlobal("navigation", fake);
  router.start();
  await tick();
  expect(router.getSnapshot().components).toEqual(["Home"]);
});

test.each(["manual", undefined] as const)(
  "INT-15 passes scroll: %s to intercept",
  async (scroll) => {
    const router = createCoreRouter([{ path: "/" }], scroll ? { scroll } : {});
    router.start();
    router.navigate("/");
    await tick();
    expect(fake.lastEvent?.interceptions[0]?.scroll).toBe(
      scroll ?? "after-transition",
    );
  },
);

test("GRD-4 a traversal that cannot be cancelled takes the fallback path", async () => {
  let allow = true;
  const router = createCoreRouter([
    { path: "/", component: "Home", beforeLoad: () => allow },
    { path: "a", component: "A" },
  ]);
  router.start();
  await tick();
  router.navigate("/a");
  await tick();
  allow = false;
  fake.uncancelableBack();
  await tick();
  expect(router.getSnapshot()).toMatchObject({
    components: ["A"],
    status: "idle",
  });
  expect(fake.currentEntry.url).toBe("http://localhost/a");
  expect(fake.entries()).toHaveLength(2);
});

test("SCR-1 recognises lazy components, also from another copy", () => {
  const load = vi.fn(() => Promise.resolve({ default: "A" }));
  const component = lazy(load);
  expect(load).not.toHaveBeenCalled();
  expect(isLazy(component)).toBe(true);
  expect(isLazy({ [Symbol.for("isorouter.lazy")]: true })).toBe(true);
  for (const value of [null, undefined, "A", () => undefined, {}])
    expect(isLazy(value)).toBe(false);
});
