/** Runs one shared scenario in a real browser; the test calls `runScenario`. */
import * as core from "#router";
import { scenarios } from "../../test/scenarios";
import type { Env } from "../../test/scenarios/harness";

const isNative = Boolean(window.navigation as Navigation | undefined);
if (!isNative) {
  const { applyPolyfill } =
    await import("@virtualstate/navigation/apply-polyfill");
  applyPolyfill();
}

const env: Env = {
  core,
  clearsTransition: isNative,
  precommit: "NavigationPrecommitController" in window,
  click(href, { download = false, post = false } = {}) {
    if (post) {
      const form = document.createElement("form");
      form.method = "post";
      form.action = href;
      document.body.append(form);
      form.submit();
      return;
    }
    const link = document.createElement("a");
    link.href = href;
    if (download) link.download = "";
    document.body.append(link);
    link.click();
  },
  setHistory(type, href) {
    if (type === "push") history.pushState(null, "", href);
    else history.replaceState(null, "", href);
  },
  stop: () => window.stop(),
};

declare global {
  interface Window {
    core: typeof core;
    runScenario: (name: string) => Promise<void>;
  }
}

window.core = core;
window.runScenario = async (name) => {
  const unhandled: unknown[] = [];
  addEventListener("unhandledrejection", ({ reason }) =>
    unhandled.push(reason),
  );
  await scenarios.find((scenario) => scenario.name === name)!.run(env);
  if (unhandled.length > 0)
    throw new Error(`Unhandled rejections: ${unhandled.map(String).join()}`);
};
