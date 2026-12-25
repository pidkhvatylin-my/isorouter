/**
 * Minimal stand-in for `window.navigation`, covering only the surface
 * `Router` touches: a single "navigate" event, `navigate()`, `back()`,
 * `forward()` and `traverseTo()` over an in-memory history stack of keyed
 * entries with state, and the `NavigateEvent` fields read by `#onNavigate`
 * (`canIntercept`, `hashChange`, `downloadRequest`, `formData`,
 * `destination.url`, `navigationType`, `signal`, `info`, `intercept()`).
 */

interface FakeNavigateEventInit {
  destinationUrl: string;
  navigationType: NavigationType;
  signal: AbortSignal;
  canIntercept?: boolean;
  hashChange?: boolean;
  downloadRequest?: string | null;
  formData?: FormData | null;
  info?: unknown;
}

export class FakeNavigateEvent extends Event {
  readonly canIntercept: boolean;
  readonly hashChange: boolean;
  readonly downloadRequest: string | null;
  readonly formData: FormData | null;
  readonly destination: NavigationDestination;
  readonly navigationType: NavigationType;
  readonly signal: AbortSignal;
  readonly info: unknown;
  #intercepted: NavigationInterceptOptions | null = null;

  constructor(init: FakeNavigateEventInit) {
    super("navigate", { cancelable: true });
    this.canIntercept = init.canIntercept ?? true;
    this.hashChange = init.hashChange ?? false;
    this.downloadRequest = init.downloadRequest ?? null;
    this.formData = init.formData ?? null;
    this.destination = {
      url: init.destinationUrl,
    } as unknown as NavigationDestination;
    this.navigationType = init.navigationType;
    this.signal = init.signal;
    this.info = init.info;
  }

  intercept(options: NavigationInterceptOptions = {}): void {
    this.#intercepted = options;
  }

  get intercepted(): NavigationInterceptOptions | null {
    return this.#intercepted;
  }
}

const FAKE_ENTRY = undefined as unknown as NavigationHistoryEntry;
const NOOP = () => undefined;

function resolved(): NavigationResult {
  return {
    committed: Promise.resolve(FAKE_ENTRY),
    finished: Promise.resolve(FAKE_ENTRY),
  };
}

function rejected(
  error = new DOMException("Cannot navigate further", "InvalidStateError"),
): NavigationResult {
  // Per spec, callers may only consume one of `committed`/`finished`; mark
  // both as handled so the unconsumed one doesn't surface as an unhandled
  // rejection.
  const committed = Promise.reject(error);
  const finished = Promise.reject(error);
  committed.catch(NOOP);
  finished.catch(NOOP);
  return { committed, finished };
}

let nextKey = 0;

/** History entry: `replace` and `updateCurrentEntry` keep its `key`. */
class FakeEntry {
  readonly key: string;
  readonly url: string;
  readonly #state: unknown;

  constructor(url: string, state?: unknown, key = `key-${nextKey++}`) {
    this.key = key;
    this.url = url;
    this.#state = state;
  }

  getState(): unknown {
    return this.#state;
  }
}

interface GoOptions {
  state?: unknown;
  info?: unknown;
}

export class FakeNavigation extends EventTarget {
  #entries: FakeEntry[];
  #index = 0;

  constructor(url: string) {
    super();
    this.#entries = [new FakeEntry(url)];
  }

  get url(): string {
    return this.#entries[this.#index]!.url;
  }

  get currentEntry(): NavigationHistoryEntry {
    return this.#entries[this.#index] as unknown as NavigationHistoryEntry;
  }

  entries(): NavigationHistoryEntry[] {
    return [...this.#entries] as unknown as NavigationHistoryEntry[];
  }

  updateCurrentEntry({ state }: NavigationUpdateCurrentEntryOptions): void {
    // `state` is a required member, and WebIDL treats undefined as missing.
    if (state === undefined) throw new TypeError("state is required");
    const { url, key } = this.#entries[this.#index]!;
    this.#entries[this.#index] = new FakeEntry(url, state, key);
  }

  navigate(
    url: string | URL,
    options: NavigationNavigateOptions = {},
  ): NavigationResult {
    const dest = new URL(url, this.url);
    const navigationType: NavigationType =
      options.history === "replace" ? "replace" : "push";
    return this.#go(dest.href, navigationType, options);
  }

  back(): NavigationResult {
    return this.#traverse(this.#index - 1);
  }

  forward(): NavigationResult {
    return this.#traverse(this.#index + 1);
  }

  traverseTo(key: string, options: NavigationOptions = {}): NavigationResult {
    return this.#traverse(
      this.#entries.findIndex((e) => e.key === key),
      options,
    );
  }

  /**
   * Test-only: dispatch a "navigate" event for a browser-driven navigation
   * (link click, hash change, form submit, download, ...) that `Router`
   * never initiates itself, so its `NavigateEvent` fields are supplied
   * directly rather than derived from `navigate()`/`back()`/`forward()`.
   */
  dispatchNavigate(
    init: Partial<FakeNavigateEventInit> = {},
  ): FakeNavigateEvent {
    const ac = new AbortController();
    const event = new FakeNavigateEvent({
      destinationUrl: this.url,
      navigationType: "push",
      signal: ac.signal,
      ...init,
    });
    this.dispatchEvent(event);
    // The browser commits a hash change itself; anything else that is not
    // intercepted would leave the document.
    if (event.intercepted || event.hashChange) {
      this.#entries = [
        ...this.#entries.slice(0, this.#index + 1),
        new FakeEntry(event.destination.url),
      ];
      this.#index++;
      void event.intercepted?.handler?.();
    }
    return event;
  }

  #traverse(index: number, options?: NavigationOptions): NavigationResult {
    const entry = this.#entries[index];
    if (!entry) return rejected();
    return this.#go(entry.url, "traverse", options, index);
  }

  #go(
    url: string,
    navigationType: NavigationType,
    { state, info }: GoOptions = {},
    index = this.#index,
  ): NavigationResult {
    const ac = new AbortController();
    const event = new FakeNavigateEvent({
      destinationUrl: url,
      navigationType,
      signal: ac.signal,
      info,
    });
    this.dispatchEvent(event);

    if (event.defaultPrevented)
      return rejected(new DOMException("Navigation was aborted", "AbortError"));

    const intercepted = event.intercepted;
    if (!intercepted) return resolved();

    if (navigationType === "push") {
      this.#entries = [
        ...this.#entries.slice(0, this.#index + 1),
        new FakeEntry(url, state),
      ];
      this.#index++;
    } else if (navigationType === "replace") {
      const { key } = this.#entries[this.#index]!;
      this.#entries[this.#index] = new FakeEntry(url, state, key);
    } else {
      this.#index = index;
    }

    // Per spec, `committed` settles as soon as the entry/URL update above
    // commits, independent of `finished` and the intercept handler: it
    // stays fulfilled even if the handler's promise goes on to reject.
    const committed = Promise.resolve(FAKE_ENTRY);
    const finished = Promise.resolve()
      .then(() => intercepted.handler?.())
      .then(() => FAKE_ENTRY);
    return { committed, finished };
  }
}
