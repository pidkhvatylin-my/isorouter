/**
 * Shared by the unit tests (fake navigation) and the browser tests (real one).
 * A scenario must not import a router or a test library: both come from outside,
 * so the same scenarios can judge any implementation of the specs.
 */
import type * as Core from "#router";

export type Routes = readonly Core.RouteConfig<string>[];
export type Snapshot = Core.RouterSnapshot<string>;

export interface Env {
  core: Pick<typeof Core, "createCoreRouter" | "lazy">;
  /** False when the browser has no `precommitHandler`. */
  precommit: boolean;
  /** False for the polyfill, which never clears `navigation.transition`. */
  clearsTransition: boolean;
  /** The user clicks a link, or submits a POST form. */
  click(href: string, options?: { download?: boolean; post?: boolean }): void;
  /** `history.pushState` or `history.replaceState`. */
  setHistory(type: "push" | "replace", href: string): void;
  /** The user presses Stop. */
  stop(): void;
}

export interface Scenario {
  /** Starts with the ID of the requirement. */
  name: string;
  /** The URL the document was opened at. */
  at: string;
  /** Set when the outcome is specific to one path. */
  only?: "main" | "fallback";
  run: (env: Env) => Promise<void>;
}

export function scenario(
  name: string,
  run: Scenario["run"],
  options: { at?: string; only?: Scenario["only"] } = {},
): Scenario {
  return { name, run, at: "/", ...options };
}

export class Page {
  readonly router: Core.AnyRouter;
  /** Every published snapshot, in order. */
  readonly seen: Snapshot[] = [];
  /** Every snapshot passed to `onCommit`. */
  readonly commits: Snapshot[] = [];
  readonly errors: unknown[] = [];

  constructor(
    private readonly env: Env,
    routes: Routes,
    options: Core.RouterOptions<string> = {},
  ) {
    this.router = env.core.createCoreRouter(routes, {
      onCommit: (snapshot: Snapshot) => this.commits.push(snapshot),
      onError: (error: unknown) => this.errors.push(error),
      ...options,
    });
    this.router.subscribe((snapshot: Snapshot) => this.seen.push(snapshot));
  }

  get snapshot(): Snapshot {
    return this.router.getSnapshot() as Snapshot;
  }
  get statuses(): string[] {
    return this.seen.map((snapshot) => snapshot.status);
  }

  /** Starts the router, waits, and forgets what was published so far. */
  async start(): Promise<this> {
    this.router.start();
    await this.settled();
    this.forget();
    return this;
  }

  /** Opens a URL and waits until the router and the browser are done. */
  async go(href: string, options?: Core.NavigateOptions): Promise<void> {
    this.router.navigate(href, options);
    await this.settled();
  }

  async back(): Promise<void> {
    await traverse(() => this.router.back());
    await this.settled();
  }

  async settled(): Promise<void> {
    let quiet = 0;
    for (let i = 0; i < 400; i++) {
      await sleep(5);
      const busy =
        this.snapshot.status === "navigating" ||
        (this.env.clearsTransition && navigation.transition !== null);
      quiet = busy ? 0 : quiet + 1;
      if (quiet === 4) return;
    }
    throw new Error(`Never settled: ${show(this.snapshot)}`);
  }

  forget(): void {
    this.seen.length = 0;
    this.commits.length = 0;
    this.errors.length = 0;
  }
}

export function open(
  env: Env,
  routes: Routes,
  options?: Core.RouterOptions<string>,
): Promise<Page> {
  return new Page(env, routes, options).start();
}

/** Waits until a traversal has changed the entry, or has been dropped. */
async function traverse(start: () => void): Promise<void> {
  const changed = new Promise((resolve) => {
    navigation.addEventListener("currententrychange", resolve, { once: true });
    navigation.addEventListener("navigateerror", resolve, { once: true });
  });
  start();
  await Promise.race([changed, sleep(300)]);
}

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A promise that never settles. */
export const never = <T = void>() => new Promise<T>(() => undefined);

export function deferred<T = void>(): PromiseWithResolvers<T> {
  return Promise.withResolvers<T>();
}

export const path = (url: string | URL): string => {
  const { pathname, search, hash } = new URL(url);
  return pathname + search + hash;
};

/** Paths of all history entries, with the current one in brackets. */
export function history(): string[] {
  return navigation
    .entries()
    .map((entry) =>
      entry.key === navigation.currentEntry?.key
        ? `[${path(entry.url!)}]`
        : path(entry.url!),
    );
}

export function equal(actual: unknown, expected: unknown, what = "value") {
  const [a, b] = [show(actual), show(expected)];
  if (a !== b) throw new Error(`${what}\n  expected ${b}\n  actual   ${a}`);
}

export function ok(condition: unknown, what: string): void {
  if (!condition) throw new Error(`Expected: ${what}`);
}

function show(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (item === undefined) return "(undefined)";
    if (item instanceof Error || item instanceof DOMException)
      return `${item.name}: ${item.message}`;
    return item;
  });
}
