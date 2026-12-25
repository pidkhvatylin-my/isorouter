/**
 * Framework-agnostic router implementation for @isorouter/core.
 *
 * Wires the Navigation API to the route-matching algorithm: intercepts
 * `navigate` events, runs `beforeLoad` guards (root → leaf), resolves lazy
 * components, and publishes immutable snapshots to subscribers so it can plug
 * directly into `useSyncExternalStore`, `createSubscriber`, `shallowRef`, etc.
 */

import { isLazy, type LazyComponent } from "./lazy";
import { matchRoutes } from "./matcher";

import type {
  GuardContext,
  MetadataContext,
  NavTarget,
  NavigationKind,
  RouteConfig,
  RouteMetadata,
  RouterOptions,
  RouterSnapshot,
  RouterStatus,
} from "./types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

export type Unsubscribe = () => void;

const NOOP = () => undefined;
const SAFE_ORIGIN = "http://localhost/";
/** Shared by every router, hence frozen. */
const EMPTY_METADATA: Partial<RouteMetadata> = Object.freeze({});

function initialUrl(): URL {
  return new URL(typeof location !== "undefined" ? location.href : SAFE_ORIGIN);
}

function normalizePath(p: string): string {
  let end = p.length;
  while (end > 0 && p.charCodeAt(end - 1) === 47 /* "/" */) end--;
  return end === 0 ? "/" : p.slice(0, end);
}

/**
 * Navigations the router must leave to the browser: cross-document or otherwise
 * uninterceptable nav, in-page hash changes, downloads, and same-document form
 * submissions (which should reach the server). Cheap boolean checks only — the
 * origin check lives in #onNavigate since it needs the parsed destination URL.
 */
function shouldNotIntercept(e: NavigateEvent): boolean {
  return (
    !e.canIntercept ||
    e.hashChange ||
    e.downloadRequest != null || // download attr present: filename, or "" for bare `download`
    e.formData != null // POST form submission carries an entry list — let it reach the server
  );
}

/** The history entry a published page belongs to. */
interface Origin {
  key: string | undefined;
  url: string;
  state: unknown;
  status: RouterStatus;
}

/** The final state of a navigation; `error` and `metadata` default to empty. */
type PublishedResult<C> = Omit<RouterSnapshot<C>, "error" | "metadata"> &
  Partial<Pick<RouterSnapshot<C>, "error" | "metadata">>;

/**
 * Reject metadata that would spread into nothing or into garbage: a promise
 * loses its data, a string or an array becomes numbered keys.
 */
function assertMetadata(value: unknown, route: RouteConfig): void {
  const isPromise = typeof (value as PromiseLike<unknown>).then === "function";

  if (typeof value === "object" && !Array.isArray(value) && !isPromise) return;

  // The error below replaces the promise's own; do not report both.
  if (isPromise) Promise.resolve(value).catch(NOOP);

  const got = isPromise
    ? "a promise (metadata functions must be synchronous)"
    : Array.isArray(value)
      ? "an array"
      : `a ${typeof value}`;

  throw new TypeError(
    `[isorouter] metadata of route "${route.path ?? "(no path)"}" must be an ` +
      `object, got ${got}`,
  );
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Framework-agnostic router built on the Navigation API.
 * Generic over the component type `C`; adapters fix `C` (Svelte/React/Vue).
 * State is published as an immutable snapshot (stable reference until it changes).
 */
export class Router<const T extends readonly RouteConfig<C>[], C = unknown> {
  readonly routes: T;
  #options: RouterOptions;
  #snapshot: RouterSnapshot<C>;
  #subs = new Set<(s: RouterSnapshot<C>) => void>();
  #commitAbort: AbortController | null = null;
  #started = false;
  /** Where the published page lives in history; a blocked navigation returns here. */
  #origin: Origin | null = null;
  /** Where the first load started, for a block before anything was published. */
  #firstLoad: { key: string | undefined; url: string | null; state: unknown } =
    {
      key: undefined,
      url: null,
      state: undefined,
    };
  /** `info` of every restoring navigation, and of the one still pending. */
  #restores = new WeakSet<object>();
  #pendingRestore: object | null = null;
  #listener = (e: NavigateEvent) => this.#onNavigate(e);

  constructor(routes: T, options: RouterOptions = {}) {
    this.routes = routes;
    this.#options = options;
    this.#snapshot = {
      components: [],
      params: {},
      url: initialUrl(),
      status: "idle",
      error: null,
      metadata: EMPTY_METADATA,
    };
  }

  // ─── External-Store Contract ──────────────────────────────────────────────

  subscribe = (fn: (s: RouterSnapshot<C>) => void): Unsubscribe => {
    this.#subs.add(fn);

    return () => {
      this.#subs.delete(fn);
    };
  };

  /** Referentially stable between notifications (changes only inside #emit). */
  getSnapshot = (): RouterSnapshot<C> => this.#snapshot;

  #emit(patch: Partial<RouterSnapshot<C>>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };

    for (const fn of this.#subs) fn(this.#snapshot);
  }

  /** Emit the final state of a navigation. */
  #publish(result: PublishedResult<C>): void {
    this.#trackOrigin(result.status);
    this.#emit({ error: null, metadata: EMPTY_METADATA, ...result });
  }

  /**
   * Publish the result of a navigation and report it to `onCommit`. An error
   * thrown there is reported once, without calling `onCommit` again for it.
   */
  #finish(result: PublishedResult<C>): void {
    this.#publish(result);

    const committed = this.#snapshot;

    try {
      this.#options.onCommit?.(committed);
    } catch (err) {
      // Keep the original error, or the newer navigation `onCommit` started.
      if (committed.status !== "error" && this.#snapshot === committed)
        this.#publish({
          components: [],
          params: {},
          url: committed.url,
          status: "error",
          error: err,
        });
      this.#options.onError?.(err);
    }
  }

  /** Remember the current history entry as the home of the published page. */
  #trackOrigin(status: RouterStatus): void {
    const entry = globalThis.navigation?.currentEntry;

    this.#origin = {
      key: entry?.key,
      url: entry?.url ?? location.href,
      state: entry?.getState(),
      status,
    };
  }

  // ─── Lifecycle ────────────────────────────────────────────────────────────

  start(): void {
    if (this.#started || !globalThis.navigation) return;

    this.#started = true;

    // A page left over from an earlier run is not something to return to.
    this.#origin = null;
    this.#pendingRestore = null;
    this.#firstLoad = {
      key: navigation.currentEntry?.key,
      url: location.href,
      state: navigation.currentEntry?.getState(),
    };
    navigation.addEventListener("navigate", this.#listener);
    void this.#commit(new URL(location.href), "reload");
  }

  stop(): void {
    if (!this.#started) return;

    this.#started = false;

    this.#commitAbort?.abort();
    globalThis.navigation?.removeEventListener("navigate", this.#listener);
  }

  // ─── Imperative Navigation ────────────────────────────────────────────────

  navigate(
    to: NavTarget<T>,
    opts: { replace?: boolean; state?: unknown } = {},
  ) {
    if (!globalThis.navigation)
      throw new Error(
        "[isorouter] Navigation API unavailable — load a polyfill",
      );

    return this.#navigateRaw(to, opts.replace ?? false, opts.state);
  }

  back(): void {
    globalThis.navigation?.back()?.finished?.catch(NOOP);
  }

  forward(): void {
    globalThis.navigation?.forward()?.finished?.catch(NOOP);
  }

  #navigateRaw(to: string, replace: boolean, state?: unknown, info?: unknown) {
    const result = navigation.navigate(to, {
      history: replace ? "replace" : "push",
      state,
      info,
    });

    result.finished?.catch(NOOP); // swallow AbortError when superseded/cancelled

    return result;
  }

  // ─── Active-Link Helper ───────────────────────────────────────────────────

  isActive(href: string, opts: { exact?: boolean } = {}): boolean {
    const target = normalizePath(
      new URL(href, this.#snapshot.url.origin).pathname,
    );
    const path = normalizePath(this.#snapshot.url.pathname);

    if (opts.exact || target === "/") return path === target;

    return path === target || path.startsWith(target + "/");
  }

  // ─── Interception ─────────────────────────────────────────────────────────

  #onNavigate(e: NavigateEvent): void {
    // Checked first: a restore must be handled even if only the hash differs.
    if (this.#restores.has(e.info as object)) {
      this.#onRestore(e);
      return;
    }

    if (shouldNotIntercept(e)) return;

    const url = new URL(e.destination.url);

    if (url.origin !== location.origin) return;

    // Hash changes and state updates bypass the router, so look again at where
    // the page lives now, unless a navigation has already moved away from it.
    const { status } = this.#snapshot;
    if (this.#origin && !this.#pendingRestore && status !== "navigating")
      this.#trackOrigin(status);

    e.intercept({
      scroll: this.#options.scroll ?? "after-transition",
      handler: () => this.#commit(url, e.navigationType, e.signal),
    });
  }

  // ─── Blocked Navigations ──────────────────────────────────────────────────

  /**
   * Return to the entry the published page belongs to. By now the browser has
   * committed the blocked URL, so this is a navigation of its own, recognised
   * by its `info`.
   */
  async #restore(blockedUrl: URL): Promise<void> {
    const { key, url, state } = this.#origin ?? this.#firstLoad;
    const current = navigation.currentEntry?.key;

    if (
      key !== undefined &&
      key !== current &&
      navigation.entries().some((entry) => entry.key === key)
    ) {
      await this.#return((info) => navigation.traverseTo(key, { info }));
      return;
    }

    // A replace or reload keeps the entry, and a later push can drop it. During
    // the first load, go back only if another navigation replaced its URL.
    const canReplace =
      this.#origin !== null || (key === current && url !== blockedUrl.href);

    if (url !== null && canReplace) {
      await this.#return((info) => this.#navigateRaw(url, true, state, info));
      return;
    }

    // The first load itself is blocked: there is nothing to return to.
    this.#finish({
      components: [],
      params: {},
      url: blockedUrl,
      status: "blocked",
    });
  }

  /**
   * Run a restoring navigation. The blocked one must stay pending until it
   * takes over, or the browser would report the blocked one as a success.
   */
  async #return(navigate: (info: object) => NavigationResult): Promise<void> {
    const info = (this.#pendingRestore = {});
    this.#restores.add(info);

    try {
      const result = navigate(info);
      result.finished?.catch(NOOP);
      await result.committed;
    } catch {
      // Cancelled by the app, unless a newer navigation has taken over.
      if (this.#pendingRestore === info) this.#endRestore();
    }
  }

  #endRestore(): void {
    this.#pendingRestore = null;
    this.#emit({ status: this.#origin?.status ?? "blocked" });
  }

  #onRestore(e: NavigateEvent): void {
    const url = new URL(e.destination.url);

    if (!e.canIntercept) return;

    if (this.#pendingRestore && !this.#origin) {
      // Back to a first page that never finished loading: load it now.
      e.intercept({
        scroll: this.#options.scroll ?? "after-transition",
        handler: () => this.#commit(url, e.navigationType, e.signal),
      });
      return;
    }

    // A newer navigation can commit before the restoring traversal lands. The
    // traversal cannot be cancelled reliably, so return to the newer entry.
    const overtakenBy = this.#pendingRestore
      ? undefined
      : navigation.currentEntry?.key;
    const wasLoading = this.#snapshot.status === "navigating";

    e.intercept({
      scroll: "manual",
      focusReset: "manual",
      handler: async () => {
        const origin = this.#origin;

        if (overtakenBy === undefined) {
          // An unfinished replace may have changed the entry's URL meanwhile.
          if (origin && url.href !== origin.url)
            await this.#return((info) =>
              this.#navigateRaw(origin.url, true, origin.state, info),
            );
          // The page never left the screen: only the status needs restoring.
          else this.#endRestore();
        } else if (!wasLoading) await this.#restore(url);
        else {
          // Landing here aborted the newer navigation; run it again.
          this.#commitAbort?.abort();
          navigation.traverseTo(overtakenBy).finished?.catch(NOOP);
        }
      },
    });
  }

  // ─── Commit State Machine ─────────────────────────────────────────────────

  async #commit(
    url: URL,
    navigationType: NavigationKind,
    external?: AbortSignal,
  ): Promise<void> {
    this.#commitAbort?.abort();
    this.#pendingRestore = null;

    const abortController = new AbortController();
    this.#commitAbort = abortController;

    external?.addEventListener("abort", () => abortController.abort(), {
      once: true,
    });
    this.#emit({ status: "navigating" });

    try {
      const matched = matchRoutes(this.routes, url.pathname);

      if (!matched) {
        this.#finish({
          components: [],
          params: {},
          url,
          status: "not-found",
        });
        return;
      }

      const ctx: GuardContext = {
        params: matched.params,
        url,
        pathname: url.pathname,
        signal: abortController.signal,
        navigationType,
      };

      for (const route of matched.chain) {
        if (!route.beforeLoad) continue;

        const result = await route.beforeLoad(ctx);

        if (abortController.signal.aborted) return;

        if (result === false) {
          await this.#restore(url);
          return;
        }

        if (typeof result === "string") {
          // Guard strings may be user-derived (e.g. a ?next= param); reject
          // cross-origin targets so a guard can't be turned into an open
          // redirect. Resolving against the current URL also catches
          // protocol-relative (//evil.com) and opaque (javascript:) targets,
          // whose origin won't match. Same-origin / relative paths pass through.
          const target = new URL(result, this.#snapshot.url.href);
          if (target.origin !== this.#snapshot.url.origin)
            throw new Error(
              `[isorouter] beforeLoad returned a cross-origin redirect ` +
                `("${result}"); only same-origin paths are allowed`,
            );

          // The first load now continues at the target; going back to its old
          // URL would only redirect again.
          if (url.href === this.#firstLoad.url) this.#firstLoad.url = null;

          this.#navigateRaw(result, true); // redirect
          return;
        }
      }

      const components = await this.#resolve(matched.chain);
      if (abortController.signal.aborted) return;

      const metadata = this.#buildMetadata(matched.chain, ctx);

      this.#finish({
        components,
        params: matched.params,
        url,
        status: "idle",
        metadata,
      });
    } catch (err) {
      if (abortController.signal.aborted) return;

      this.#finish({
        components: [],
        params: {},
        url,
        status: "error",
        error: err,
      });
      this.#options.onError?.(err);
    }
  }

  async #resolve(chain: RouteConfig<C>[]): Promise<C[]> {
    const withComponent = chain.filter(
      (r): r is RouteConfig<C> & { component: C | LazyComponent<C> } =>
        r.component != null,
    );

    return Promise.all(
      withComponent.map(async (r) => {
        const comp = r.component;

        if (!isLazy(comp)) return comp;

        comp.resolved ??= (await comp.load()).default;

        return comp.resolved;
      }),
    );
  }

  #buildMetadata(
    chain: RouteConfig<C>[],
    ctx: MetadataContext,
  ): Partial<RouteMetadata> {
    let out = EMPTY_METADATA;

    for (const route of chain) {
      const m = route.metadata;
      const value = typeof m === "function" ? m(ctx) : m;

      if (value == null) continue;

      assertMetadata(value, route);
      out = { ...out, ...value };
    }

    return out;
  }
}

export function createCoreRouter<
  const T extends readonly RouteConfig<C>[],
  C = unknown,
>(routes: T, options?: RouterOptions): Router<T, C> {
  return new Router(routes, options);
}

export type AnyRouter<C = unknown> = Router<readonly RouteConfig<C>[], C>;
