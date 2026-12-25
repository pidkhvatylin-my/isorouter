import { expect, test } from "../test";
import type { Page } from "@playwright/test";

test("beforeLoad returning a string redirects (replacing the entry)", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => window.__router.navigate("/redirect-from"));

  await expect(page).toHaveURL("/redirect-to");
  await expect(page.getByTestId("page")).toHaveText("redirect-target");
});

test("beforeLoad returning false blocks navigation and restores the current URL", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => window.__router.navigate("/blocked"));

  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("page")).toHaveText("home");
});

test("a blocked navigation returns to the original history entry", async ({
  page,
}) => {
  await page.goto("/about");
  await expect(page.getByTestId("page")).toHaveText("about");
  const key = await page.evaluate(() => navigation.currentEntry!.key);

  await page.evaluate(() => window.__router.navigate("/blocked"));

  await expect(page).toHaveURL("/about");
  await expect(page.getByTestId("page")).toHaveText("about");
  await expect
    .poll(() => page.evaluate(() => navigation.currentEntry!.key))
    .toBe(key);
});

const LATE_POPSTATE =
  "@virtualstate/navigation traverses with an asynchronous history.go() and " +
  "ignores the popstate it causes, so a navigation started before that lands " +
  "leaves the address bar on the wrong URL.";

const NO_HASH_ENTRY =
  "@virtualstate/navigation does not add an entry for a hash change.";

test.describe("history after a blocked navigation", () => {
  /** Session history as paths, plus the current index and the address bar. */
  const history = (page: Page) =>
    page.evaluate(() => {
      const path = (url: string) => {
        const { pathname, hash } = new URL(url);
        return pathname + hash;
      };
      return {
        entries: navigation.entries().map((e) => path(e.url!)),
        index: navigation.currentEntry!.index,
        url: path(location.href),
      };
    });

  const visit = async (page: Page, id: string) => {
    await page.evaluate(
      (to) => window.__router.navigate(to),
      `/gate/${id}` as const,
    );
    await expect(page.getByTestId("page")).toHaveText(`gate:${id}`);
    await expect(page).toHaveURL(`/gate/${id}`);
  };

  const status = (page: Page) =>
    page.evaluate(() => window.__router.getSnapshot().status);

  const close = (page: Page, id: string) =>
    page.evaluate((id) => window.__closedGates.add(id), id);

  test("going back to a blocked page keeps every entry", async ({
    page,
    polyfill,
  }) => {
    test.fixme(polyfill, LATE_POPSTATE);
    await page.goto("/gate/a");
    await visit(page, "b");
    await visit(page, "c");
    await close(page, "b");

    await page.evaluate(() => window.__router.back());

    await expect
      .poll(() => history(page))
      .toEqual({
        entries: ["/gate/a", "/gate/b", "/gate/c"],
        index: 2,
        url: "/gate/c",
      });
    await expect(page.getByTestId("page")).toHaveText("gate:c");
  });

  test("a blocked replace restores the URL and the state", async ({ page }) => {
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await page.evaluate(() =>
      navigation.updateCurrentEntry({ state: { draft: 1 } }),
    );
    await close(page, "b");

    await page.evaluate(() =>
      window.__router.navigate("/gate/b", { replace: true }),
    );

    await expect
      .poll(() => history(page))
      .toEqual({ entries: ["/gate/a"], index: 0, url: "/gate/a" });
    expect(
      await page.evaluate(() => navigation.currentEntry!.getState() as unknown),
    ).toEqual({ draft: 1 });
  });

  test("a blocked push returns to a hash entry", async ({ page, polyfill }) => {
    test.fixme(polyfill, NO_HASH_ENTRY);
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await page.evaluate(() => (location.hash = "x"));
    await expect(page).toHaveURL("/gate/a#x");
    await close(page, "b");

    await page.evaluate(() => window.__router.navigate("/gate/b"));

    await expect
      .poll(() => history(page))
      .toEqual({
        entries: ["/gate/a", "/gate/a#x", "/gate/b"],
        index: 1,
        url: "/gate/a#x",
      });
  });

  test("a navigation that overtakes the restore wins", async ({
    page,
    polyfill,
  }) => {
    test.fixme(polyfill, LATE_POPSTATE);
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await close(page, "b");

    await page.evaluate(async () => {
      window.__router.navigate("/gate/b");
      // Let the guard block and the restore start, then navigate again.
      for (let i = 0; i < 3; i++) await Promise.resolve();
      window.__router.navigate("/gate/c");
    });
    await page.waitForTimeout(300);

    await expect(page).toHaveURL("/gate/c");
    await expect(page.getByTestId("page")).toHaveText("gate:c");
    expect(await status(page)).toBe("idle");
  });

  test("a slow navigation that overtakes the restore wins", async ({
    page,
    polyfill,
  }) => {
    test.fixme(polyfill, LATE_POPSTATE);
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await close(page, "b");

    await page.evaluate(async () => {
      window.__router.navigate("/gate/b");
      for (let i = 0; i < 3; i++) await Promise.resolve();
      window.__router.navigate("/slow/1");
    });

    await expect(page.getByTestId("page")).toHaveText("slow:1");
    await expect(page).toHaveURL("/slow/1");
    expect(await status(page)).toBe("idle");
  });

  test("a page stays when a reload or a link to itself is blocked", async ({
    page,
  }) => {
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await close(page, "a");

    await page.evaluate(() => window.__router.navigate("/gate/a"));
    await expect.poll(() => status(page)).toBe("idle");
    await expect(page.getByTestId("page")).toHaveText("gate:a");

    await page.evaluate(
      () => void navigation.reload().finished?.catch(() => undefined),
    );
    await expect.poll(() => status(page)).toBe("idle");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
  });

  test("the status settles when only the hash differs from the blocked URL", async ({
    page,
    polyfill,
  }) => {
    test.fixme(polyfill, NO_HASH_ENTRY);
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await page.evaluate(() => (location.hash = "x"));
    await close(page, "a");

    await page.evaluate(() => window.__router.navigate("/gate/a"));

    await expect(page).toHaveURL("/gate/a#x");
    await expect.poll(() => status(page)).toBe("idle");
  });

  test("a block after an unfinished replace restores the URL", async ({
    page,
    polyfill,
  }) => {
    test.fixme(polyfill, LATE_POPSTATE);
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");

    await page.evaluate(() => {
      window.__router.navigate("/slow/1", { replace: true });
      window.__router.navigate("/blocked");
    });

    await expect
      .poll(() => history(page))
      .toEqual({ entries: ["/gate/a", "/blocked"], index: 0, url: "/gate/a" });
    await expect.poll(() => status(page)).toBe("idle");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
  });

  test("a restarted router blocks its first load", async ({ page }) => {
    await page.goto("/gate/a");
    await expect(page.getByTestId("page")).toHaveText("gate:a");
    await close(page, "a");

    await page.evaluate(() => {
      window.__router.stop();
      window.__router.start();
    });

    await expect(page.getByTestId("page")).toHaveText("blocked");
    await expect(page).toHaveURL("/gate/a");
  });

  test("a block during the first load returns to the first page", async ({
    page,
  }) => {
    await page.goto("/slow/1");
    await page.evaluate(() => window.__router.navigate("/blocked"));

    await expect(page.getByTestId("page")).toHaveText("slow:1");
    await expect(page).toHaveURL("/slow/1");
  });

  for (const replace of [false, true]) {
    test(`\`finished\` rejects for a blocked ${replace ? "replace" : "push"}`, async ({
      page,
    }) => {
      await page.goto("/gate/a");
      await expect(page.getByTestId("page")).toHaveText("gate:a");
      await close(page, "b");

      const outcome = await page.evaluate(
        (replace) =>
          window.__router.navigate("/gate/b", { replace }).finished!.then(
            () => "resolved",
            (err: DOMException) => err.name,
          ),
        replace,
      );

      expect(outcome).toBe("AbortError");
    });
  }
});

test("a guard that blocks the first load runs once and shows the blocked state", async ({
  page,
}) => {
  await page.goto("/blocked");

  await expect(page).toHaveURL("/blocked");
  await expect(page.getByTestId("page")).toHaveText("blocked");

  await page.evaluate(() => window.__router.navigate("/about"));
  await expect(page.getByTestId("page")).toHaveText("about");
});

test("a superseded navigation's guard is aborted before its side effect runs", async ({
  page,
}) => {
  await page.goto("/");

  await page.evaluate(() => {
    window.__router.navigate("/slow/1");
    window.__router.navigate("/slow/2");
  });

  await expect(page).toHaveURL("/slow/2");
  await expect(page.getByTestId("page")).toHaveText("slow:2");
  await expect(page.evaluate(() => window.__slowLog)).resolves.toEqual(["2"]);
});
