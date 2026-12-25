import { expect, test } from "@playwright/test";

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
