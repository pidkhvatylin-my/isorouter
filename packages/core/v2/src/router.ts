import {
  canPrecommit,
  currentOrigin,
  handleRestore,
  restore,
} from "./fallback";
import { initialState, NO_METADATA, transition } from "./machine";
import type { StateEvent } from "./machine";
import {
  matchNotFound,
  matchRoutes,
  segmentsOf,
  validateRoutes,
} from "./matcher";
import type { Match } from "./matcher";
import { currentUrl, isOwned, isSamePage, resolveRedirect } from "./navigation";
import {
  buildMetadata,
  findScreen,
  firstUnloaded,
  loadComponents,
  resolveComponents,
} from "./screens";
import type {
  NavigateOptions,
  NavTarget,
  RouteConfig,
  RouterOptions,
  RouterSnapshot,
} from "./types";

const MAX_REDIRECTS = 10;

/** One attempt to show one URL. */
interface Run<C> {
  /** Changes when a guard redirects before the commit. */
  url: URL;
  readonly type: NavigationType;
  readonly controller: AbortController;
  /** History state, kept across redirects. */
  readonly state: unknown;
  redirects: number;
  /** True once the browser shows this URL. */
  committed: boolean;
  match: Resolved<C>;
  /** Index in the chain of the route being worked on. */
  at: number;
}

interface Resolved<C> extends Match<C> {
  /** False if no route matched the URL. */
  found: boolean;
  /** The screen to show then. */
  notFound: C | undefined;
}

type Outcome =
  | { type: "pass" }
  | { type: "block" }
  | { type: "redirect"; url: URL }
  | { type: "error"; error: unknown };

/** Carries the length of a redirect chain to the next navigation. */
class RedirectInfo {
  constructor(readonly count: number) {}
}

const ignore = () => undefined;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class Router<const R extends readonly RouteConfig<any>[], C = unknown> {
  readonly #routes: readonly RouteConfig<C>[];
  readonly #options: RouterOptions<C>;
  readonly #listeners = new Set<(snapshot: RouterSnapshot<C>) => void>();
  #state = initialState<C>(new URL(currentUrl()));
  #started = false;
  #run: Run<C> | null = null;

  constructor(routes: R, options: RouterOptions<C> = {}) {
    validateRoutes(routes);
    this.#routes = routes;
    this.#options = options;
  }

  subscribe = (
    listener: (snapshot: RouterSnapshot<C>) => void,
  ): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  getSnapshot = (): RouterSnapshot<C> => this.#state.snapshot;

  start(): void {
    const navigation = getNavigation();
    if (this.#started || !navigation) return;
    this.#started = true;
    navigation.addEventListener("navigate", this.#onNavigate);
    const type = this.#state.loaded
      ? "reload"
      : (navigation.activation?.navigationType ?? "reload");
    void this.#enter(type, 0);
  }

  stop(): void {
    if (!this.#started) return;
    this.#started = false;
    getNavigation()?.removeEventListener("navigate", this.#onNavigate);
    const run = this.#run;
    if (!run) return;
    this.#run = null;
    run.controller.abort();
    this.#dispatch({ type: "cancel" });
  }

  navigate(to: NavTarget<R>, options: NavigateOptions = {}): NavigationResult {
    const navigation = getNavigation();
    if (!navigation)
      throw new Error("[isorouter] The Navigation API is not available");
    return handled(
      navigation.navigate(to, {
        history: options.replace ? "replace" : "auto",
        state: options.state,
      }),
    );
  }

  back(): void {
    const navigation = getNavigation();
    if (navigation) handled(navigation.back());
  }

  forward(): void {
    const navigation = getNavigation();
    if (navigation) handled(navigation.forward());
  }

  isActive(href: string, { exact = false } = {}): boolean {
    const { url } = this.#state.snapshot;
    const target = segmentsOf(new URL(href, url).pathname);
    const current = segmentsOf(url.pathname);
    if ((exact || target.length === 0) && target.length !== current.length)
      return false;
    return target.every((segment, i) => segment === current[i]);
  }

  // Publishing

  #dispatch(event: StateEvent<C>): void {
    const before = this.#state.snapshot;
    this.#state = transition(this.#state, event);
    if (this.#state.snapshot === before) return;
    for (const listener of [...this.#listeners]) {
      try {
        listener(this.#state.snapshot);
      } catch (error) {
        this.#options.onError?.(error);
      }
    }
  }

  #begin(
    init: Pick<Run<C>, "url" | "type" | "state" | "redirects" | "committed">,
  ): Run<C> {
    const previous = this.#run;
    const run: Run<C> = {
      ...init,
      controller: new AbortController(),
      match: { chain: [], params: {}, found: false, notFound: undefined },
      at: 0,
    };
    this.#run = run;
    // Last, because an abort listener may navigate too.
    previous?.controller.abort();
    this.#dispatch({ type: "start" });
    return run;
  }

  /** Publishes a result. */
  #settle(run: Run<C>, result: Partial<RouterSnapshot<C>>): void {
    if (this.#run !== run) return;
    this.#run = null;
    const snapshot = resultOf(run, result);
    this.#dispatch({ type: "settle", snapshot });
    const { onCommit, onError } = this.#options;
    try {
      onCommit?.(snapshot);
    } catch (error) {
      if (snapshot.status !== "error" && !this.#isBusy())
        this.#dispatch({
          type: "settle",
          snapshot: resultOf(run, { status: "error", error }),
        });
      onError?.(error);
    }
    if (snapshot.status === "error") onError?.(snapshot.error);
  }

  #isBusy(): boolean {
    return this.#run !== null;
  }

  /** Ends a run that changed nothing on screen. */
  #cancel(run: Run<C>): void {
    if (this.#run !== run) return;
    this.#run = null;
    const { loaded, settled } = this.#state;
    if (loaded && isSamePage(new URL(currentUrl()), settled.url))
      this.#dispatch({ type: "cancel" });
    // The run interrupted the loading of the page the browser is at.
    else void this.#enter("reload", run.redirects);
  }

  /** Shows the URL the browser is already at, without a `navigate` event. */
  async #enter(type: NavigationType, redirects: number): Promise<void> {
    const run = this.#begin({
      url: new URL(currentUrl()),
      type,
      state: undefined,
      redirects,
      committed: true,
    });
    try {
      const outcome = await this.#check(run);
      if (outcome.type === "block") this.#settle(run, { status: "blocked" });
      else await this.#finish(run, outcome);
    } catch (error) {
      if (!run.controller.signal.aborted) throw error;
    }
  }

  // Talking to the browser

  #onNavigate = (event: NavigateEvent): void => {
    if (handleRestore(event)) return;
    if (!isOwned(event)) {
      // Any navigation, even a download, makes the browser drop a pending one.
      if (this.#run?.controller.signal.aborted) this.#cancel(this.#run);
      return;
    }
    const url = new URL(event.destination.url);
    if (
      !this.#run?.committed &&
      this.#state.loaded &&
      event.destination.sameDocument &&
      isSamePage(url, this.#state.settled.url)
    ) {
      globalThis.navigation.addEventListener(
        "currententrychange",
        () => this.#dispatch({ type: "move", url: new URL(currentUrl()) }),
        { once: true, signal: event.signal },
      );
      return;
    }
    const info: unknown = event.info;
    const run = this.#begin({
      url,
      type: event.navigationType,
      state: event.destination.getState(),
      redirects: info instanceof RedirectInfo ? info.count : 0,
      committed: false,
    });
    this.#watch(run, event.signal);
    // A subscriber may have navigated or stopped the router already.
    if (run.controller.signal.aborted) return;
    if (canPrecommit(event)) this.#intercept(event, run);
    else this.#interceptWithFallback(event, run);
  };

  /** The browser does not say why it aborts, only that a newer event follows. */
  #watch(run: Run<C>, signal: AbortSignal): void {
    const onAbort = () => {
      run.controller.abort(signal.reason);
      // A newer navigation would begin in this task. If none does, it was Stop
      // or another listener.
      setTimeout(() => {
        if (this.#run !== run) return;
        if (run.committed) void this.#fail(run, signal.reason);
        else this.#cancel(run);
      });
    };
    if (signal.aborted) onAbort();
    else
      signal.addEventListener("abort", onAbort, {
        signal: run.controller.signal,
      });
  }

  #intercept(event: NavigateEvent, run: Run<C>): void {
    let outcome: Outcome = { type: "pass" };
    // The platform cannot redirect a traversal or a reload.
    const history =
      run.type === "push" || run.type === "replace" ? run.type : null;
    event.intercept({
      scroll: this.#options.scroll ?? "after-transition",
      precommitHandler: async (controller) => {
        outcome = await this.#check(
          run,
          history
            ? ({ href }) =>
                controller.redirect(href, {
                  history: href === currentUrl() ? "replace" : history,
                })
            : undefined,
        );
        if (outcome.type !== "block") return;
        this.#cancel(run);
        throw blocked();
      },
      handler: () => {
        run.committed = true;
        return this.#finish(run, outcome);
      },
    });
  }

  #interceptWithFallback(event: NavigateEvent, run: Run<C>): void {
    const origin = currentOrigin();
    event.intercept({
      scroll: this.#options.scroll ?? "after-transition",
      handler: async () => {
        run.committed = true;
        const outcome = await this.#check(run);
        if (outcome.type !== "block") return this.#finish(run, outcome);
        // So that restoring, which aborts this event, does not look like Stop.
        run.controller.abort();
        if (origin)
          await restore(origin, () => this.#run === run).catch(ignore);
        this.#cancel(run);
        throw blocked();
      },
    });
  }

  // Working on a run

  /** Matches the URL and runs the guards, following redirects if possible. */
  async #check(run: Run<C>, redirect?: (url: URL) => void): Promise<Outcome> {
    try {
      for (;;) {
        run.controller.signal.throwIfAborted();
        run.match = this.#resolve(run.url.pathname);
        const result = await this.#runGuards(run);
        if (result === true) return { type: "pass" };
        if (result === false) return { type: "block" };
        const url = resolveRedirect(result, run.url);
        if (++run.redirects > MAX_REDIRECTS)
          throw new Error("[isorouter] Too many redirects");
        if (!redirect) return { type: "redirect", url };
        redirect(url);
        run.url = url;
      }
    } catch (error) {
      run.controller.signal.throwIfAborted();
      return { type: "error", error };
    }
  }

  #resolve(pathname: string): Resolved<C> {
    const match = matchRoutes(this.#routes, pathname);
    if (match) return { ...match, found: true, notFound: undefined };
    const layout = matchNotFound(this.#routes, pathname);
    return {
      chain: layout?.chain ?? [],
      params: layout?.params ?? {},
      found: false,
      notFound: layout?.chain.at(-1)?.notFound,
    };
  }

  async #runGuards(run: Run<C>): Promise<boolean | string> {
    const { signal } = run.controller;
    const { chain, params } = run.match;
    for (const [i, { beforeLoad }] of chain.entries()) {
      run.at = i;
      const result = await beforeLoad?.({
        params,
        url: run.url,
        pathname: run.url.pathname,
        signal,
        navigationType: run.type,
      });
      signal.throwIfAborted();
      if (result === false || typeof result === "string") return result;
    }
    return true;
  }

  /** Continues once the browser shows the URL. */
  #finish(run: Run<C>, outcome: Outcome): Promise<void> {
    switch (outcome.type) {
      case "redirect":
        this.#redirectAfterCommit(run, outcome.url);
        return Promise.resolve();
      case "error":
        return this.#fail(run, outcome.error);
      default:
        return this.#show(run);
    }
  }

  #redirectAfterCommit(run: Run<C>, { href }: URL): void {
    const { committed, finished } = globalThis.navigation.navigate(href, {
      history: "replace",
      state: run.state,
      info: new RedirectInfo(run.redirects),
    });
    finished?.catch(ignore);
    committed?.catch((error: unknown) => this.#fail(run, error));
  }

  async #show(run: Run<C>): Promise<void> {
    const { signal } = run.controller;
    const { chain, params, found, notFound } = run.match;
    const { url } = run;
    try {
      const pending = firstUnloaded(chain);
      if (pending >= 0) {
        run.at = pending;
        const screen = findScreen(chain, pending, "loading");
        if (screen) {
          const layouts = resolveComponents(chain.slice(0, screen.keep));
          const components = [...layouts, screen.component];
          this.#dispatch({ type: "loading", components, params, url });
        }
        const failure = await loadComponents(chain);
        signal.throwIfAborted();
        if (failure) {
          run.at = failure.at;
          throw failure.error;
        }
      }
      const components = resolveComponents(chain);
      if (!found) {
        if (notFound !== undefined) components.push(notFound);
        this.#settle(run, { status: "not-found", components, params });
        return;
      }
      const metadata = {};
      for (const [i, route] of chain.entries()) {
        run.at = i;
        const context = { params, url, pathname: url.pathname };
        Object.assign(metadata, buildMetadata(route, context));
      }
      this.#settle(run, { components, params, metadata });
    } catch (error) {
      signal.throwIfAborted();
      await this.#fail(run, error);
    }
  }

  /** Publishes an error, with the nearest `error` screen that can be shown. */
  async #fail(run: Run<C>, error: unknown): Promise<void> {
    const { chain, params } = run.match;
    let at = run.at;
    let screen = findScreen(chain, at, "error");
    while (screen) {
      const layouts = chain.slice(0, screen.keep);
      const failure = await loadComponents(layouts);
      if (!failure) {
        const components = [...resolveComponents(layouts), screen.component];
        this.#settle(run, { status: "error", error, components, params });
        return;
      }
      at = failure.at;
      screen = findScreen(chain, at, "error");
    }
    this.#settle(run, { status: "error", error });
  }
}

export function createCoreRouter<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const R extends readonly RouteConfig<any>[],
  C = unknown,
>(routes: R, options?: RouterOptions<C>): Router<R, C> {
  return new Router<R, C>(routes, options);
}

function resultOf<C>(
  { url }: Run<C>,
  result: Partial<RouterSnapshot<C>>,
): RouterSnapshot<C> {
  return {
    components: [],
    params: {},
    url,
    status: "idle",
    error: undefined,
    metadata: NO_METADATA,
    ...result,
  };
}

/** Read at call time, so a polyfill can be installed late. */
function getNavigation(): Navigation | undefined {
  return globalThis.navigation;
}

/** A blocked navigation is not an unhandled error for a caller that ignores it. */
function handled(result: NavigationResult): NavigationResult {
  result.committed?.catch(ignore);
  result.finished?.catch(ignore);
  return result;
}

function blocked(): DOMException {
  return new DOMException(
    "[isorouter] A guard blocked the navigation",
    "AbortError",
  );
}
