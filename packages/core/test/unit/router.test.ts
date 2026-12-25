/**
 * Integration tests for `Router` / `createCoreRouter` from @isorouter/core.
 *
 * Uses `FakeNavigation` from `@isorouter/test-utils` to drive the Navigation
 * API without a real browser, covering the full lifecycle: start/stop, guard
 * execution (root → leaf), lazy loading, abort races, and the external-store
 * contract.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeNavigation } from "@isorouter/test-utils";
import { lazy } from "../../src/lazy";
import { createCoreRouter, Router } from "../../src/router";
import type {
  GuardContext,
  MetadataContext,
  RouteConfig,
} from "../../src/types";

declare module "../../src/types" {
  interface RouteMetadata {
    title?: string;
    section?: string;
  }
}

let nav: FakeNavigation;

beforeEach(() => {
  nav = new FakeNavigation("http://localhost/");
  vi.stubGlobal("navigation", nav);
  vi.stubGlobal("location", new URL("http://localhost/"));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Wait for any pending `#commit` microtasks to settle. */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function deferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const basicRoutes = [
  { path: "/", component: "home", metadata: { title: "Home" } },
  { path: "about", component: "about" },
] as const satisfies readonly RouteConfig<string>[];

describe("external-store contract", () => {
  it("notifies subscribers on each commit until unsubscribed", async () => {
    const router = createCoreRouter(basicRoutes);
    const fn = vi.fn();
    const unsubscribe = router.subscribe(fn);

    router.start();
    await flush();
    // Once for the "navigating" patch, once for the committed snapshot.
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(router.getSnapshot());

    const callsBeforeUnsubscribe = fn.mock.calls.length;
    unsubscribe();
    router.navigate("/about");
    await flush();

    expect(fn).toHaveBeenCalledTimes(callsBeforeUnsubscribe); // no further notifications
    expect(router.getSnapshot().url.pathname).toBe("/about");
  });
});

describe("lifecycle", () => {
  it("does not start or commit when the Navigation API is unavailable", () => {
    vi.stubGlobal("navigation", undefined);
    const router = new Router(basicRoutes);

    router.start();

    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual([]);
  });

  it("start() is idempotent", async () => {
    const router = new Router(basicRoutes);
    const addSpy = vi.spyOn(nav, "addEventListener");

    router.start();
    router.start();
    await flush();

    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["home"]);
  });

  it("stop() removes the listener and aborts an in-flight commit", async () => {
    const guard = deferred();
    const routes = [
      { path: "/", component: "home" },
      {
        path: "slow",
        component: "slow",
        beforeLoad: () => guard.promise,
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/slow");
    await flush(); // guard is pending

    router.stop();
    guard.resolve();
    await flush();

    // The abort fires inside the still-pending guard, so the commit never
    // reaches its emit — status is left at "navigating" and the URL/
    // components from before the aborted navigation are preserved.
    expect(router.getSnapshot().status).toBe("navigating");
    expect(router.getSnapshot().components).toEqual(["home"]);

    const removeSpy = vi.spyOn(nav, "removeEventListener");
    router.stop(); // second stop() is a no-op
    expect(removeSpy).not.toHaveBeenCalled();
  });
});

describe("running without browser globals", () => {
  it("falls back to a safe default URL when location is unavailable", () => {
    vi.stubGlobal("location", undefined);
    const router = new Router(basicRoutes);

    expect(router.getSnapshot().url.href).toBe("http://localhost/");
  });
});

describe("imperative navigation without the Navigation API", () => {
  it("navigate() throws", () => {
    vi.stubGlobal("navigation", undefined);
    const router = new Router(basicRoutes);

    expect(() => router.navigate("/about")).toThrow(
      /Navigation API unavailable/,
    );
  });

  it("back() and forward() are no-ops", () => {
    vi.stubGlobal("navigation", undefined);
    const router = new Router(basicRoutes);

    expect(() => router.back()).not.toThrow();
    expect(() => router.forward()).not.toThrow();
  });
});

describe("#onNavigate interception guards", () => {
  it("ignores hash-only navigations", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    const before = router.getSnapshot();
    nav.dispatchNavigate({
      destinationUrl: "http://localhost/#section",
      hashChange: true,
    });
    await flush();

    expect(router.getSnapshot()).toBe(before);
  });

  it("ignores navigations carrying a download request", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    const before = router.getSnapshot();
    // Per spec, `<a download>` (bare attribute) yields downloadRequest === ""
    // — a genuine download — so any non-null value is skipped. (The
    // @virtualstate/navigation polyfill separately reports "" for plain clicks
    // too, which is why link clicks degrade to full-page nav under it; see README.)
    nav.dispatchNavigate({
      destinationUrl: "http://localhost/about",
      downloadRequest: "",
    });
    await flush();

    expect(router.getSnapshot()).toBe(before);
  });

  it("ignores POST form submissions", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    const before = router.getSnapshot();
    nav.dispatchNavigate({
      destinationUrl: "http://localhost/about",
      formData: new FormData(),
    });
    await flush();

    expect(router.getSnapshot()).toBe(before);
  });

  it("ignores navigations that cannot be intercepted", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    const before = router.getSnapshot();
    nav.dispatchNavigate({
      destinationUrl: "http://localhost/about",
      canIntercept: false,
    });
    await flush();

    expect(router.getSnapshot()).toBe(before);
  });

  it("ignores cross-origin destinations", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    const before = router.getSnapshot();
    nav.dispatchNavigate({ destinationUrl: "https://example.com/" });
    await flush();

    expect(router.getSnapshot()).toBe(before);
  });

  it("intercepts a same-origin navigation it didn't initiate itself (e.g. a link click)", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    nav.dispatchNavigate({ destinationUrl: "http://localhost/about" });
    await flush();

    expect(router.getSnapshot().url.pathname).toBe("/about");
    expect(router.getSnapshot().components).toEqual(["about"]);
  });
});

describe("not-found", () => {
  it("renders a not-found snapshot for an unmatched path", async () => {
    const router = new Router(basicRoutes);
    router.start();
    await flush();

    router.navigate("/does-not-exist" as never);
    await flush();

    const snapshot = router.getSnapshot();
    expect(snapshot.status).toBe("not-found");
    expect(snapshot.components).toEqual([]);
    expect(snapshot.error).toBeNull();
  });
});

describe("guards", () => {
  it("blocks navigation and restores the previous URL when beforeLoad returns false", async () => {
    const routes = [
      { path: "/", component: "home" },
      { path: "blocked", component: "blocked", beforeLoad: () => false },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/blocked");
    await flush();

    const snapshot = router.getSnapshot();
    expect(snapshot.url.pathname).toBe("/");
    expect(snapshot.status).toBe("idle");
    expect(snapshot.components).toEqual(["home"]);
  });

  it("publishes status 'blocked' when the first load is blocked, running the guard once", async () => {
    // Without a page to restore, blocking used to re-run the guard forever.
    // Allow after a few runs so a regression fails instead of hanging.
    const guard = vi.fn(() => guard.mock.calls.length > 5);
    const onCommit = vi.fn();
    const onError = vi.fn();
    const routes = [
      { path: "/", component: "home", beforeLoad: guard },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes, { onCommit, onError });

    router.start();
    await flush();

    expect(guard).toHaveBeenCalledTimes(1);
    expect(router.getSnapshot()).toMatchObject({
      components: [],
      params: {},
      status: "blocked",
      error: null,
      metadata: {},
    });
    expect(router.getSnapshot().url.pathname).toBe("/");
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(router.getSnapshot());
    expect(onError).not.toHaveBeenCalled();
  });

  it("does not loop when a second navigation is blocked after a blocked first load", async () => {
    const guard = vi.fn(() => guard.mock.calls.length > 5);
    const routes = [
      { path: "/", component: "home", beforeLoad: guard },
      { path: "about", component: "about", beforeLoad: () => false },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/about");
    await flush();

    expect(guard).toHaveBeenCalledTimes(1);
    expect(router.getSnapshot().status).toBe("blocked");
    expect(router.getSnapshot().components).toEqual([]);
  });

  it("navigates normally after a blocked first load", async () => {
    const guard = vi.fn(() => guard.mock.calls.length > 5);
    const routes = [
      { path: "/", component: "home", beforeLoad: guard },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/about");
    await flush();

    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["about"]);
  });

  it("redirects (replace) when beforeLoad returns a path", async () => {
    const routes = [
      { path: "/", component: "home" },
      { path: "redirect", beforeLoad: () => "/about" },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/redirect");
    await flush();

    const snapshot = router.getSnapshot();
    expect(snapshot.url.pathname).toBe("/about");
    expect(snapshot.status).toBe("idle");
    expect(snapshot.components).toEqual(["about"]);
  });

  it("rejects a cross-origin redirect from a guard instead of navigating away", async () => {
    const routes = [
      { path: "/", component: "home" },
      { path: "evil", beforeLoad: () => "https://evil.com" },
    ] as const satisfies readonly RouteConfig<string>[];
    const onError = vi.fn();
    const router = new Router(routes, { onError });

    router.start();
    await flush();
    router.navigate("/evil");
    await flush();

    const snapshot = router.getSnapshot();
    expect(snapshot.status).toBe("error");
    expect(snapshot.url.origin).not.toBe("https://evil.com");
    expect(onError).toHaveBeenCalledOnce();
    expect(snapshot.error).toBeInstanceOf(Error);
    expect((snapshot.error as Error).message).toMatch(/cross-origin redirect/);
  });

  it("sets status to 'error' and calls onError when a guard throws", async () => {
    const boom = new Error("boom");
    const routes = [
      { path: "/", component: "home" },
      {
        path: "broken",
        component: "broken",
        beforeLoad: () => {
          throw boom;
        },
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const onError = vi.fn();
    const router = new Router(routes, { onError });

    router.start();
    await flush();
    router.navigate("/broken");
    await flush();

    const snapshot = router.getSnapshot();
    expect(snapshot.status).toBe("error");
    expect(snapshot.error).toBe(boom);
    expect(snapshot.components).toEqual([]);
    expect(onError).toHaveBeenCalledWith(boom);
  });

  it("runs guards root -> leaf across a nested chain", async () => {
    const order: string[] = [];
    const routes = [
      {
        path: "dashboard",
        component: "layout",
        beforeLoad: () => void order.push("layout"),
        children: [
          {
            path: "settings",
            component: "settings",
            beforeLoad: () => void order.push("settings"),
          },
        ],
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/dashboard/settings");
    await flush();

    expect(order).toEqual(["layout", "settings"]);
    expect(router.getSnapshot().components).toEqual(["layout", "settings"]);
  });
});

describe("abort / race", () => {
  it("a superseding navigation wins over a slower in-flight one", async () => {
    const slow = deferred();
    const routes = [
      { path: "/", component: "home" },
      { path: "slow", component: "slow", beforeLoad: () => slow.promise },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();

    router.navigate("/slow");
    await flush(); // commit A is awaiting `slow.promise`

    router.navigate("/about"); // commit B aborts A, completes immediately
    await flush();

    expect(router.getSnapshot().url.pathname).toBe("/about");
    expect(router.getSnapshot().status).toBe("idle");

    slow.resolve(); // A's guard resolves after being superseded
    await flush();

    // A must not clobber B's already-committed snapshot.
    expect(router.getSnapshot().url.pathname).toBe("/about");
    expect(router.getSnapshot().components).toEqual(["about"]);
  });

  it("swallows an error from a guard that throws after being superseded", async () => {
    const guard = deferred();
    const onError = vi.fn();
    const routes = [
      { path: "/", component: "home" },
      {
        path: "broken",
        component: "broken",
        beforeLoad: async () => {
          await guard.promise;
          throw new Error("too late");
        },
      },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes, { onError });

    router.start();
    await flush();

    router.navigate("/broken");
    await flush(); // commit A is awaiting `guard.promise`

    router.navigate("/about"); // aborts A
    await flush();

    guard.resolve(); // A's beforeLoad now throws, but its signal is aborted
    await flush();

    expect(router.getSnapshot().url.pathname).toBe("/about");
    expect(router.getSnapshot().status).toBe("idle");
    expect(onError).not.toHaveBeenCalled();
  });

  it("a superseding navigation wins over a slower lazy component load", async () => {
    const slowLoad = deferred<{ default: string }>();
    const routes = [
      { path: "/", component: "home" },
      { path: "slow", component: lazy(() => slowLoad.promise) },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();

    router.navigate("/slow");
    await flush(); // commit A is awaiting the lazy import

    router.navigate("/about");
    await flush();

    expect(router.getSnapshot().url.pathname).toBe("/about");

    slowLoad.resolve({ default: "slow-page" });
    await flush();

    expect(router.getSnapshot().url.pathname).toBe("/about");
    expect(router.getSnapshot().components).toEqual(["about"]);
  });
});

describe("onCommit", () => {
  const routes = [
    { path: "/", component: "home" },
    { path: "blocked", component: "blocked", beforeLoad: () => false },
    { path: "moved", component: "moved", beforeLoad: () => "/" },
    {
      path: "broken",
      component: "broken",
      beforeLoad: () => {
        throw new Error("boom");
      },
    },
  ] as const satisfies readonly RouteConfig<string>[];

  it.each([
    ["/", "idle"],
    ["/does-not-exist", "not-found"],
    ["/broken", "error"],
    ["/blocked", "blocked"],
  ])("is called once when loading %s ends as %s", async (path, status) => {
    vi.stubGlobal("location", new URL(path, "http://localhost"));
    const onCommit = vi.fn();
    const router = new Router(routes, { onCommit });

    router.start();
    await flush();

    expect(router.getSnapshot().status).toBe(status);
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(router.getSnapshot());
  });

  it("is called once for a redirect, with the target page", async () => {
    const onCommit = vi.fn();
    const router = new Router(routes, { onCommit });
    router.start();
    await flush();
    onCommit.mockClear();

    router.navigate("/moved");
    await flush();

    expect(onCommit).toHaveBeenCalledExactlyOnceWith(router.getSnapshot());
    expect(router.getSnapshot().url.pathname).toBe("/");
  });

  it("reports its own error and is not called again for it", async () => {
    const bug = new Error("bug in onCommit");
    const onError = vi.fn();
    const onCommit = vi.fn(() => {
      throw bug;
    });
    const router = new Router(routes, { onCommit, onError });

    router.start();
    await flush();

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledExactlyOnceWith(bug);
    expect(router.getSnapshot()).toMatchObject({ status: "error", error: bug });
  });

  it("keeps the original error on screen when it throws for an error page", async () => {
    vi.stubGlobal("location", new URL("http://localhost/broken"));
    const onError = vi.fn();
    const router = new Router(routes, {
      onError,
      onCommit: () => {
        throw new Error("bug in onCommit");
      },
    });

    router.start();
    await flush();

    expect(router.getSnapshot().error).toEqual(new Error("boom"));
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("can navigate away from a not-found page", async () => {
    const seen: string[] = [];
    const router = new Router(routes, {
      onCommit: ({ status }) => {
        seen.push(status);
        if (status === "not-found") router.navigate("/");
      },
    });
    router.start();
    await flush();
    router.navigate("/does-not-exist" as never);
    await flush();
    await flush();

    expect(seen).toEqual(["idle", "not-found", "idle"]);
    expect(router.getSnapshot().components).toEqual(["home"]);
  });
});

describe("lazy loading", () => {
  it("resolves a lazy component once and caches it across navigations", async () => {
    const load = vi.fn(() => Promise.resolve({ default: "user-page" }));
    const routes = [
      { path: "/", component: "home" },
      { path: "users/:id", component: lazy(load) },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();

    router.navigate("/users/1");
    await flush();
    expect(router.getSnapshot().components).toEqual(["user-page"]);

    router.navigate("/");
    await flush();
    router.navigate("/users/2");
    await flush();

    expect(router.getSnapshot().components).toEqual(["user-page"]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("isActive", () => {
  const routes = [
    { path: "/", component: "home" },
    {
      path: "dashboard",
      component: "layout",
      children: [{ path: "settings", component: "settings" }],
    },
  ] as const satisfies readonly RouteConfig<string>[];

  it("treats '/' as exact-only", async () => {
    const router = new Router(routes);
    router.start();
    await flush();

    expect(router.isActive("/")).toBe(true);

    router.navigate("/dashboard");
    await flush();

    expect(router.isActive("/")).toBe(false);
  });

  it("matches as a prefix unless exact is set", async () => {
    const router = new Router(routes);
    router.start();
    await flush();

    router.navigate("/dashboard/settings");
    await flush();

    expect(router.isActive("/dashboard")).toBe(true);
    expect(router.isActive("/dashboard", { exact: true })).toBe(false);
    expect(router.isActive("/dashboard/settings", { exact: true })).toBe(true);
    expect(router.isActive("/about")).toBe(false);
  });
});

describe("normalizePath (trailing-slash stripping)", () => {
  const routes = [
    { path: "/", component: "home" },
    { path: "foo", component: "foo" },
  ] as const satisfies readonly RouteConfig<string>[];

  it.each([
    ["/foo/", "/foo", "strips single trailing slash"],
    ["/foo///", "/foo", "strips multiple trailing slashes"],
    ["/", "/", "root stays root"],
    ["/foo", "/foo", "no trailing slash — no-op"],
  ])("isActive treats %s same as %s (%s)", async (withSlash, withoutSlash) => {
    const router = new Router(routes);
    router.start();
    await flush();

    expect(router.isActive(withSlash)).toBe(router.isActive(withoutSlash));
  });
});

describe("metadata", () => {
  it("shallow-merges root -> leaf, child keys overriding parent keys", async () => {
    const routes = [
      {
        path: "dashboard",
        component: "layout",
        metadata: { title: "Dashboard", section: "app" },
        children: [
          {
            path: "settings",
            component: "settings",
            metadata: { title: "Settings" },
          },
        ],
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/dashboard/settings");
    await flush();

    // Leaf's `title` overrides the parent's, but the parent's `section`
    // (absent from the leaf) is still carried — this is a shallow merge,
    // not "deepest wins" like the old `title` semantics.
    expect(router.getSnapshot().metadata).toEqual({
      title: "Settings",
      section: "app",
    });
  });

  it("carries a parent-only key down to a leaf that declares no metadata", async () => {
    const routes = [
      {
        path: "dashboard",
        component: "layout",
        metadata: { title: "Dashboard" },
        children: [{ path: "overview", component: "overview" }],
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/dashboard/overview");
    await flush();

    expect(router.getSnapshot().metadata).toEqual({ title: "Dashboard" });
  });

  it("uses a leaf-only metadata chain untouched by any ancestor", async () => {
    const routes = [
      {
        path: "dashboard",
        component: "layout",
        children: [
          {
            path: "settings",
            component: "settings",
            metadata: { title: "Settings" },
          },
        ],
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/dashboard/settings");
    await flush();

    expect(router.getSnapshot().metadata).toEqual({ title: "Settings" });
  });

  it("invokes the function form with { params, url, pathname }", async () => {
    let seen: MetadataContext | undefined;
    const routes = [
      {
        path: "concerts/:city",
        component: "concerts",
        metadata: (ctx: MetadataContext) => {
          seen = ctx;
          return { title: `Concerts in ${ctx.params.city}` };
        },
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/concerts/kyiv");
    await flush();

    expect(router.getSnapshot().metadata).toEqual({
      title: "Concerts in kyiv",
    });
    // `MetadataContext` is a structural subset of the `GuardContext` passed
    // in — `signal` / `navigationType` are simply along for the ride.
    expect(seen?.url).toBeInstanceOf(URL);
    expect(seen).toEqual(
      expect.objectContaining({
        params: { city: "kyiv" },
        pathname: "/concerts/kyiv",
      }),
    );
  });

  it("is {} when nothing in the chain declares metadata", async () => {
    const routes = [
      { path: "/", component: "home" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();

    expect(router.getSnapshot().metadata).toEqual({});
  });

  it("is {} on a not-found navigation", async () => {
    const router = new Router(basicRoutes);

    router.start();
    await flush();
    router.navigate("/does-not-exist" as never);
    await flush();

    expect(router.getSnapshot().metadata).toEqual({});
  });

  it("is {} on an errored navigation", async () => {
    const boom = new Error("boom");
    const routes = [
      {
        path: "broken",
        component: "broken",
        metadata: { title: "Broken" },
        beforeLoad: () => {
          throw boom;
        },
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes, { onError: vi.fn() });

    router.start();
    await flush();
    router.navigate("/broken");
    await flush();

    expect(router.getSnapshot().status).toBe("error");
    expect(router.getSnapshot().metadata).toEqual({});
  });

  it("is not invoked for a blocked navigation", async () => {
    const metadataFn = vi.fn(() => ({ title: "Blocked" }));
    const routes = [
      { path: "/", component: "home" },
      {
        path: "blocked",
        component: "blocked",
        metadata: metadataFn,
        beforeLoad: () => false,
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/blocked");
    await flush();

    expect(metadataFn).not.toHaveBeenCalled();
  });

  it("is not invoked for a redirected navigation", async () => {
    const metadataFn = vi.fn(() => ({ title: "Redirect" }));
    const routes = [
      { path: "/", component: "home" },
      {
        path: "redirect",
        metadata: metadataFn,
        beforeLoad: () => "/about",
      },
      { path: "about", component: "about" },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);

    router.start();
    await flush();
    router.navigate("/redirect");
    await flush();

    expect(metadataFn).not.toHaveBeenCalled();
  });

  it("shares one frozen empty object, so a write cannot leak between routers", async () => {
    const router = new Router([{ path: "/", component: "home" }] as const);
    router.start();
    await flush();

    const { metadata } = router.getSnapshot();
    expect(() => {
      (metadata as { title?: string }).title = "leaked";
    }).toThrow(TypeError);
    expect(new Router(basicRoutes).getSnapshot().metadata).toEqual({});
  });

  it.each([
    ["a promise", () => Promise.resolve({ title: "Late" }), "a promise"],
    ["a rejected promise", () => Promise.reject(new Error("x")), "a promise"],
    ["a string", () => "About", "a string"],
    ["an array", () => ["About"], "an array"],
    ["a static string", "About", "a string"],
  ])("reports %s instead of an object as an error", async (_, value, got) => {
    const onError = vi.fn();
    const routes = [
      {
        path: "docs",
        component: "docs",
        children: [{ path: "about", component: "about", metadata: value }],
      },
    ] as unknown as RouteConfig<string>[];
    const router = createCoreRouter<RouteConfig<string>[], string>(routes, {
      onError,
    });
    vi.stubGlobal("location", new URL("http://localhost/docs/about"));

    router.start();
    await flush();

    expect(router.getSnapshot().status).toBe("error");
    expect(onError).toHaveBeenCalledTimes(1);
    const [error] = onError.mock.calls[0] as [Error];
    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toContain('"about"');
    expect(error.message).toContain(got);
  });

  it("treats a function that returns nothing as no metadata", async () => {
    const routes = [
      { path: "/", component: "home", metadata: () => undefined },
    ] as unknown as RouteConfig<string>[];
    const router = createCoreRouter<RouteConfig<string>[], string>(routes);

    router.start();
    await flush();

    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().metadata).toEqual({});
  });

  it("reports a metadata function that throws", async () => {
    const boom = new Error("boom");
    const onError = vi.fn();
    const router = new Router(
      [
        {
          path: "/",
          component: "home",
          metadata: () => {
            throw boom;
          },
        },
      ] as const,
      { onError },
    );

    router.start();
    await flush();

    expect(router.getSnapshot().status).toBe("error");
    expect(onError).toHaveBeenCalledExactlyOnceWith(boom);
  });

  it("lands in the same snapshot as components on commit", async () => {
    const routes = [
      {
        path: "/",
        component: "home",
        metadata: { title: "Home" },
      },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = new Router(routes);
    const fn = vi.fn();
    router.subscribe(fn);

    router.start();
    await flush();

    const committed = fn.mock.calls
      .map(([snapshot]) => snapshot as ReturnType<typeof router.getSnapshot>)
      .find((snapshot) => snapshot.status === "idle");

    expect(committed?.components).toEqual(["home"]);
    expect(committed?.metadata).toEqual({ title: "Home" });
  });
});

describe("back / forward", () => {
  it("traverse the in-memory history", async () => {
    const router = new Router(basicRoutes);

    router.start();
    await flush();
    router.navigate("/about");
    await flush();
    expect(router.getSnapshot().url.pathname).toBe("/about");

    router.back();
    await flush();
    expect(router.getSnapshot().url.pathname).toBe("/");

    router.forward();
    await flush();
    expect(router.getSnapshot().url.pathname).toBe("/about");
  });

  it("back() at the start of history is a safe no-op", async () => {
    const router = new Router(basicRoutes);

    router.start();
    await flush();
    const before = router.getSnapshot();

    router.back();
    await flush();

    expect(router.getSnapshot()).toBe(before);
  });
});

describe("history after a blocked navigation", () => {
  /** Paths in the session history, with the current one in brackets. */
  const history = () =>
    nav
      .entries()
      .map((e) => {
        const { pathname, hash } = new URL(e.url!);
        const path = pathname + hash;
        return e.key === nav.currentEntry.key ? `[${path}]` : path;
      })
      .join(" ");

  /** A router whose routes block while their path is in `blocked`. */
  async function setup() {
    const blocked = new Set<string>();
    // Give up after a while so an endless loop fails instead of hanging.
    const guard = vi.fn(
      (ctx: GuardContext) =>
        guard.mock.calls.length > 20 || !blocked.has(ctx.pathname),
    );
    const route = (path: string) => ({
      path,
      component: path,
      beforeLoad: guard,
    });
    const onCommit = vi.fn();
    const router = createCoreRouter<RouteConfig<string>[], string>(
      ["/", "a", "b", "c"].map(route),
      { onCommit },
    );
    const go = async (
      to: string,
      opts?: { replace?: boolean; state?: unknown },
    ) => {
      router.navigate(to as never, opts);
      await flush();
    };

    router.start();
    await flush();
    await go("/a", { replace: true, state: "state-a" });

    return { router, blocked, guard, onCommit, go };
  }

  it("keeps every entry when going back is blocked", async () => {
    const { router, blocked, go } = await setup();
    await go("/b");
    await go("/c");
    blocked.add("/b");

    router.back();
    await flush();

    expect(history()).toBe("/a /b [/c]");
    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["c"]);
  });

  it("returns to the original entry when a push is blocked", async () => {
    const { router, blocked, go } = await setup();
    const { key } = nav.currentEntry;
    blocked.add("/b");

    await go("/b");

    expect(history()).toBe("[/a] /b");
    expect(nav.currentEntry.key).toBe(key);
    expect(nav.currentEntry.getState()).toBe("state-a");
    expect(router.getSnapshot().components).toEqual(["a"]);
  });

  it("puts the URL and state back when a replace is blocked", async () => {
    const { router, blocked, go } = await setup();
    blocked.add("/b");

    await go("/b", { replace: true, state: "state-b" });

    expect(history()).toBe("[/a]");
    expect(nav.currentEntry.getState()).toBe("state-a");
    expect(router.getSnapshot().status).toBe("idle");
  });

  it("restores the state current at the time, not the one from the commit", async () => {
    const { blocked, go } = await setup();
    nav.updateCurrentEntry({ state: "updated" });
    blocked.add("/b");

    await go("/b", { replace: true });

    expect(nav.currentEntry.getState()).toBe("updated");
  });

  it("returns to an entry created by a hash navigation", async () => {
    const { blocked, go } = await setup();
    nav.dispatchNavigate({
      destinationUrl: "http://localhost/a#x",
      hashChange: true,
    });
    blocked.add("/b");

    await go("/b");

    expect(history()).toBe("/a [/a#x] /b");
  });

  it("does not re-run guards or onCommit for the restored page", async () => {
    const { blocked, guard, onCommit, go } = await setup();
    blocked.add("/b");
    guard.mockClear();
    onCommit.mockClear();

    await go("/b");

    expect(guard.mock.calls.map(([ctx]) => ctx.pathname)).toEqual(["/b"]);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("does not loop when the current page would now be blocked too", async () => {
    const { router, blocked, guard, go } = await setup();
    blocked.add("/a").add("/b");
    guard.mockClear();

    await go("/b");
    expect(history()).toBe("[/a] /b");

    await go("/a", { replace: true, state: "new" }); // same URL, same entry
    expect(guard).toHaveBeenCalledTimes(2);
    expect(nav.currentEntry.getState()).toBe("state-a");
    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["a"]);
  });

  it("restores a not-found page as not-found", async () => {
    const { router, blocked, go } = await setup();
    await go("/missing");
    blocked.add("/b");

    await go("/b");

    expect(history()).toBe("/a [/missing] /b");
    expect(router.getSnapshot().status).toBe("not-found");
  });

  it("falls back to a replace when the original entry is gone", async () => {
    const { router, blocked, guard, go } = await setup();
    await go("/b");
    await go("/c", { state: "state-c" });
    // Going back to /b hangs in its guard; pushing from there drops /c.
    guard.mockImplementationOnce(
      () => new Promise<boolean>(() => undefined) as unknown as boolean,
    );
    router.back();
    await flush();
    blocked.add("/a");

    await go("/a");

    expect(history()).toBe("/a /b [/c]");
    expect(nav.currentEntry.getState()).toBe("state-c");
    expect(router.getSnapshot().components).toEqual(["c"]);
  });

  it("stays on the page when a same-URL navigation without state is blocked", async () => {
    const { router, blocked, go } = await setup();
    await go("/b");
    blocked.add("/b");

    await go("/b", { replace: true });

    expect(history()).toBe("/a [/b]");
    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["b"]);
  });

  it("clears a state that the blocked replace added", async () => {
    const { router, blocked, go } = await setup();
    await go("/b");
    blocked.add("/b");

    await go("/b", { replace: true, state: "new" });

    expect(nav.currentEntry.getState()).toBeUndefined();
    expect(router.getSnapshot().status).toBe("idle");
  });

  it("returns to the first page when it was still loading", async () => {
    const page = deferred<{ default: string }>();
    const routes = [
      { path: "/", component: lazy(() => page.promise) },
      { path: "b", component: "b", beforeLoad: () => false },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = createCoreRouter<typeof routes, string>(routes);
    router.start();
    await flush();

    router.navigate("/b");
    await flush();
    page.resolve({ default: "home" });
    await flush();

    expect(history()).toBe("[/] /b");
    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["home"]);
  });

  it("returns to the first page after a blocked replace, too", async () => {
    const page = deferred<{ default: string }>();
    const routes = [
      { path: "/", component: lazy(() => page.promise) },
      { path: "b", component: "b", beforeLoad: () => false },
    ] as const satisfies readonly RouteConfig<string>[];
    const router = createCoreRouter<typeof routes, string>(routes);
    router.start();
    await flush();

    router.navigate("/b", { replace: true });
    await flush();
    page.resolve({ default: "home" });
    await flush();

    expect(history()).toBe("[/]");
    expect(router.getSnapshot().status).toBe("idle");
    expect(router.getSnapshot().components).toEqual(["home"]);
  });

  it("restores the URL when an unfinished replace had changed the entry", async () => {
    const { router, blocked, guard, go } = await setup();
    blocked.add("/b");
    guard.mockImplementationOnce(
      () => new Promise<boolean>(() => undefined) as unknown as boolean,
    );
    await go("/c", { replace: true, state: "state-c" });

    await go("/b");

    expect(history()).toBe("[/a] /b");
    expect(nav.currentEntry.getState()).toBe("state-a");
    expect(router.getSnapshot().url.pathname).toBe("/a");
    expect(router.getSnapshot().status).toBe("idle");
  });

  it("blocks the first load after a restart instead of keeping the old page", async () => {
    const { router, blocked } = await setup();
    router.stop();
    blocked.add("/a");
    vi.stubGlobal("location", new URL("http://localhost/a"));

    router.start();
    await flush();

    expect(history()).toBe("[/a]");
    expect(router.getSnapshot().status).toBe("blocked");
    expect(router.getSnapshot().components).toEqual([]);
  });

  it.each([true, false])(
    "settles the status when the app cancels the restore (replace: %s)",
    async (replace) => {
      const { router, blocked, go } = await setup();
      blocked.add("/b");
      nav.addEventListener("navigate", (e) => {
        if (nav.url.endsWith("/b")) e.preventDefault();
      });

      await go("/b", { replace });

      expect(router.getSnapshot().status).toBe("idle");
      expect(router.getSnapshot().components).toEqual(["a"]);
    },
  );

  it("reports blocked when the first load redirects to a blocked page", async () => {
    const login = vi.fn(() => login.mock.calls.length > 5);
    const router = createCoreRouter<RouteConfig<string>[], string>([
      { path: "/", beforeLoad: () => "/login" },
      { path: "login", component: "login", beforeLoad: login },
    ]);

    router.start();
    await flush();

    expect(login).toHaveBeenCalledTimes(1);
    expect(router.getSnapshot().status).toBe("blocked");
    expect(router.getSnapshot().url.pathname).toBe("/login");
  });

  describe("when a newer navigation overtakes the restore", () => {
    /** Chromium can deliver the restoring traversal after a newer navigation. */
    function delayTraversal(): () => void {
      const traverseTo = nav.traverseTo.bind(nav);
      let deliver!: () => void;
      vi.spyOn(nav, "traverseTo").mockImplementationOnce((...args) => {
        deliver = () => void traverseTo(...args);
        const pending = Promise.resolve(nav.currentEntry);
        return { committed: pending, finished: pending };
      });
      return () => deliver();
    }

    it("ends on the newer page when it has already loaded", async () => {
      const { router, blocked, onCommit, go } = await setup();
      blocked.add("/b");
      const deliver = delayTraversal();

      await go("/b");
      await go("/c");
      onCommit.mockClear();
      deliver();
      await flush();

      expect(history()).toBe("/a /b [/c]");
      expect(router.getSnapshot().components).toEqual(["c"]);
      expect(router.getSnapshot().status).toBe("idle");
      expect(onCommit).not.toHaveBeenCalled();
    });

    it("returns to the newer page when a third navigation is blocked on the way", async () => {
      const { router, blocked, go } = await setup();
      blocked.add("/b");
      const deliverFirst = delayTraversal();
      await go("/b");
      await go("/c");
      delayTraversal(); // the correction towards /c never lands in time
      deliverFirst();
      await flush();

      await go("/b");

      expect(new URL(nav.url).pathname).toBe("/c");
      expect(router.getSnapshot().url.pathname).toBe("/c");
      expect(router.getSnapshot().components).toEqual(["c"]);
      expect(router.getSnapshot().status).toBe("idle");
    });

    it("ends on the newer page when it is still loading", async () => {
      const { router, blocked, guard, go } = await setup();
      blocked.add("/b");
      const deliver = delayTraversal();
      const slow = deferred<boolean>();

      await go("/b");
      guard.mockImplementationOnce(() => slow.promise as unknown as boolean);
      await go("/c");
      deliver();
      await flush();
      slow.resolve(true);
      await flush();

      expect(history()).toBe("/a /b [/c]");
      expect(router.getSnapshot().components).toEqual(["c"]);
      expect(router.getSnapshot().status).toBe("idle");
    });
  });
});
