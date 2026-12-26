import * as core from "#router";
import { afterEach, describe, test, vi } from "vitest";
import { FakeNavigation } from "./fake-navigation";
import { scenarios } from "./scenarios";
import type { Env } from "./scenarios/harness";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A read-only `location`. */
function locationOf(fake: FakeNavigation): object {
  const part = (name: "href" | "origin" | "pathname" | "search" | "hash") => ({
    get: () => new URL(fake.currentEntry.url)[name],
  });
  return Object.defineProperties(
    {},
    {
      href: part("href"),
      origin: part("origin"),
      pathname: part("pathname"),
      search: part("search"),
      hash: part("hash"),
    },
  );
}

describe.each([
  { name: "main", precommit: true },
  { name: "fallback", precommit: false },
])("$name path", ({ name, precommit }) => {
  const selected = scenarios.filter(({ only }) => !only || only === name);

  test.each(selected)("$name", async ({ at, run }) => {
    const fake = new FakeNavigation(`http://localhost${at}`, { precommit });
    vi.stubGlobal("navigation", fake);
    // Not used by this router, but by others that run on these scenarios.
    vi.stubGlobal("location", locationOf(fake));
    if (precommit) vi.stubGlobal("NavigationPrecommitController", class {});
    const env: Env = {
      core,
      precommit,
      clearsTransition: true,
      click: (href, options) => fake.click(href, options),
      setHistory: (type, href) => fake.setHistory(type, href),
      stop: () => fake.stop(),
    };
    await run(env);
  });
});
