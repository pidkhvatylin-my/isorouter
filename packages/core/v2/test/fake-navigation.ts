/**
 * An in-memory `window.navigation` that follows the algorithms of the HTML
 * Standard (navigation API, "firing the event"), including `signal`, the
 * precommit phase, `transition` and rejected `finished` promises.
 *
 * The shared scenarios run on this fake and in Chromium, which keeps it honest.
 * Known simplifications: no focus or scroll, no documents (a navigation nobody
 * intercepts stays pending), and `isTrusted` is not checked.
 */

type HistoryChange = "push" | "replace";

class FakeEntry {
  readonly id = crypto.randomUUID();
  constructor(
    private readonly owner: FakeNavigation,
    readonly key: string,
    readonly url: string,
    public state: unknown,
  ) {}
  get index(): number {
    return this.owner.entries().indexOf(this);
  }
  getState(): unknown {
    return this.state;
  }
}

interface Tracker {
  committed: PromiseWithResolvers<FakeEntry>;
  finished: PromiseWithResolvers<FakeEntry>;
}

interface Request {
  type: NavigationType;
  url: URL;
  sameDocument?: boolean;
  state?: unknown;
  info?: unknown;
  entry?: FakeEntry;
  tracker?: Tracker;
  cancelable?: boolean;
  classic?: boolean;
  formData?: FormData;
  downloadRequest?: string;
}

interface InterceptOptions {
  precommitHandler?: (controller: object) => unknown;
  handler?: () => unknown;
  scroll?: string;
  focusReset?: string;
}

export class FakeNavigateEvent extends Event {
  readonly navigationType: NavigationType;
  readonly canIntercept: boolean;
  readonly hashChange: boolean;
  readonly signal: AbortSignal;
  readonly info: unknown;
  readonly formData: FormData | null;
  readonly downloadRequest: string | null;
  readonly destination: {
    url: string;
    key: string;
    sameDocument: boolean;
    getState: () => unknown;
  };
  readonly abortController = new AbortController();
  readonly interceptions: InterceptOptions[] = [];
  interception: "none" | "intercepted" | "committed" | "finished" = "none";
  dispatching = false;
  historyChange: HistoryChange;
  state: unknown;

  constructor(
    readonly request: Request,
    currentUrl: URL,
  ) {
    super("navigate", { cancelable: request.cancelable ?? true });
    const { type, url, entry, sameDocument = false } = request;
    this.navigationType = type;
    this.historyChange = type === "push" ? "push" : "replace";
    this.state = request.state;
    this.info = request.info;
    this.formData = request.formData ?? null;
    this.downloadRequest = request.downloadRequest ?? null;
    this.signal = this.abortController.signal;
    this.canIntercept =
      url.origin === currentUrl.origin && (sameDocument || type !== "traverse");
    this.hashChange =
      !request.classic &&
      sameDocument &&
      withoutHash(url) === withoutHash(currentUrl) &&
      url.hash !== currentUrl.hash;
    this.destination = {
      url: url.href,
      key: entry?.key ?? "",
      sameDocument,
      getState: () => this.state,
    };
  }

  intercept(options: InterceptOptions = {}): void {
    if (this.defaultPrevented) throw error("InvalidStateError");
    if (!this.canIntercept) throw error("SecurityError");
    if (!this.dispatching) throw error("InvalidStateError");
    if (options.precommitHandler && !this.cancelable)
      throw error("InvalidStateError");
    this.interception = "intercepted";
    this.interceptions.push(options);
  }
}

export class FakeNavigation extends EventTarget {
  transition: { navigationType: NavigationType; from: FakeEntry } | null = null;
  activation: { navigationType: NavigationType } | null = {
    navigationType: "push",
  };
  /** The last navigate event, for assertions about `intercept` options. */
  lastEvent: FakeNavigateEvent | null = null;
  #entries: FakeEntry[];
  #index = 0;
  #ongoing: { event: FakeNavigateEvent; tracker?: Tracker } | null = null;

  /** `precommit: false` imitates a browser that ignores `precommitHandler`. */
  constructor(
    url: string,
    private readonly options: { precommit: boolean },
  ) {
    super();
    this.#entries = [this.#entry(new URL(url).href)];
  }

  get currentEntry(): FakeEntry {
    return this.#entries[this.#index]!;
  }
  entries(): FakeEntry[] {
    return [...this.#entries];
  }

  navigate(
    to: string,
    options: { history?: string; state?: unknown; info?: unknown } = {},
  ) {
    const url = new URL(to, this.currentEntry.url);
    const same = url.href === this.currentEntry.url;
    const replace =
      options.history === "replace" || (options.history !== "push" && same);
    return this.#track((tracker) =>
      this.#fire({
        type: replace ? "replace" : "push",
        url,
        sameDocument: this.#isFragment(url),
        state: options.state,
        info: options.info,
        tracker,
      }),
    );
  }

  reload(options: { info?: unknown } = {}) {
    return this.#track((tracker) =>
      this.#fire({
        type: "reload",
        url: new URL(this.currentEntry.url),
        state: this.currentEntry.state,
        info: options.info,
        tracker,
      }),
    );
  }

  back() {
    return this.#traverse(this.#entries[this.#index - 1]);
  }
  forward() {
    return this.#traverse(this.#entries[this.#index + 1]);
  }
  traverseTo(key: string, options: { info?: unknown } = {}) {
    return this.#traverse(
      this.#entries.find((entry) => entry.key === key),
      options.info,
    );
  }

  /** The user clicks a link, or submits a form. */
  click(
    href: string,
    options: { download?: boolean; post?: boolean } = {},
  ): void {
    const url = new URL(href, this.currentEntry.url);
    this.#fire({
      type: url.href === this.currentEntry.url ? "replace" : "push",
      url,
      sameDocument: !options.download && this.#isFragment(url),
      ...(options.download && { downloadRequest: "" }),
      ...(options.post && { formData: new FormData() }),
    });
  }

  /** `history.pushState` and `history.replaceState`. */
  setHistory(type: HistoryChange, href: string): void {
    const url = new URL(href, this.currentEntry.url);
    this.#fire({ type, url, sameDocument: true, classic: true });
  }

  /** The user presses the back button without having used the page. */
  uncancelableBack(): void {
    this.#traverse(this.#entries[this.#index - 1], undefined, false);
  }

  /** `window.stop()`, or the user presses Stop. */
  stop(): void {
    this.#abort(error("AbortError"));
  }

  #entry(url: string, state?: unknown, key = crypto.randomUUID() as string) {
    return new FakeEntry(this, key, url, state);
  }

  #isFragment(url: URL): boolean {
    const current = new URL(this.currentEntry.url);
    return url.href.includes("#") && withoutHash(url) === withoutHash(current);
  }

  #track(start: (tracker: Tracker) => void) {
    const tracker = createTracker();
    start(tracker);
    return {
      committed: tracker.committed.promise,
      finished: tracker.finished.promise,
    };
  }

  #traverse(entry: FakeEntry | undefined, info?: unknown, cancelable = true) {
    return this.#track((tracker) => {
      if (!entry) {
        rejectTracker(tracker, error("InvalidStateError"));
        return;
      }
      // Traversals start in a later task, as in browsers.
      setTimeout(() =>
        this.#fire({
          type: "traverse",
          url: new URL(entry.url),
          sameDocument: true,
          state: entry.state,
          entry,
          info,
          tracker,
          cancelable,
        }),
      );
    });
  }

  /** The "inner navigate event firing algorithm". */
  #fire(request: Request): void {
    this.#abort(error("AbortError"));
    const { tracker } = request;
    const event = new FakeNavigateEvent(
      request,
      new URL(this.currentEntry.url),
    );
    this.lastEvent = event;
    this.#ongoing = tracker ? { event, tracker } : { event };
    event.dispatching = true;
    this.dispatchEvent(event);
    event.dispatching = false;

    if (event.defaultPrevented) {
      if (!event.signal.aborted) this.#abort(error("AbortError"));
      return;
    }
    if (event.interception === "none") {
      // A download, or a page load that never arrives.
      if (request.sameDocument) this.#commit(event, tracker);
      return;
    }
    this.transition = {
      navigationType: event.navigationType,
      from: this.currentEntry,
    };
    const precommit = event.interceptions.flatMap((options) =>
      this.options.precommit && options.precommitHandler
        ? [options.precommitHandler]
        : [],
    );
    if (precommit.length === 0) {
      this.#commit(event, tracker);
      return;
    }
    const controller = this.#controller(event);
    Promise.all(
      precommit.map((handler) => call(() => handler(controller))),
    ).then(
      () => this.#commit(event, tracker),
      (reason: unknown) => this.#fail(event, reason),
    );
  }

  #controller(event: FakeNavigateEvent) {
    return {
      redirect: (
        to: string,
        options: { history?: string; state?: unknown } = {},
      ) => {
        if (event.signal.aborted || event.interception !== "intercepted")
          throw error("InvalidStateError");
        if (!["push", "replace"].includes(event.navigationType))
          throw error("InvalidStateError");
        const url = new URL(to, this.currentEntry.url);
        if (url.origin !== new URL(this.currentEntry.url).origin)
          throw error("SecurityError");
        if (options.history === "push" || options.history === "replace")
          event.historyChange = options.history;
        if (options.state !== undefined) event.state = options.state;
        event.destination.url = url.href;
      },
    };
  }

  #commit(event: FakeNavigateEvent, tracker?: Tracker): void {
    if (event.signal.aborted) return;
    const apply = () => {
      if (event.signal.aborted) return;
      this.#updateEntries(event);
      if (event.interception === "intercepted")
        event.interception = "committed";
      this.dispatchEvent(new Event("currententrychange"));
      tracker?.committed.resolve(this.currentEntry);
      const handlers = event.interceptions.flatMap((options) =>
        options.handler ? [options.handler] : [],
      );
      Promise.all(handlers.map(call)).then(
        () => this.#finish(event, tracker),
        (reason: unknown) => this.#fail(event, reason),
      );
    };
    if (event.navigationType === "traverse") setTimeout(apply);
    else apply();
  }

  #updateEntries(event: FakeNavigateEvent): void {
    const { url } = event.destination;
    if (event.navigationType === "traverse") {
      this.#index = this.#entries.indexOf(event.request.entry!);
    } else if (event.navigationType === "reload") {
      // The entry stays.
    } else if (event.historyChange === "push") {
      this.#entries.splice(
        ++this.#index,
        Infinity,
        this.#entry(url, event.state),
      );
    } else {
      const { key } = this.currentEntry;
      this.#entries[this.#index] = this.#entry(url, event.state, key);
    }
  }

  #finish(event: FakeNavigateEvent, tracker?: Tracker): void {
    if (event.signal.aborted) return;
    event.interception = "finished";
    this.#ongoing = null;
    this.transition = null;
    tracker?.finished.resolve(this.currentEntry);
    this.dispatchEvent(new Event("navigatesuccess"));
  }

  #fail(event: FakeNavigateEvent, reason: unknown): void {
    if (!event.signal.aborted) this.#abort(reason);
  }

  /** "Abort the ongoing navigation". */
  #abort(reason: unknown): void {
    const ongoing = this.#ongoing;
    if (!ongoing) return;
    const { event, tracker } = ongoing;
    if (event.dispatching) event.preventDefault();
    this.#ongoing = null;
    this.transition = null;
    event.abortController.abort(reason);
    if (tracker) rejectTracker(tracker, reason);
    this.dispatchEvent(new Event("navigateerror"));
  }
}

function createTracker(): Tracker {
  const tracker: Tracker = {
    committed: Promise.withResolvers(),
    finished: Promise.withResolvers(),
  };
  // The standard marks only this one as handled.
  tracker.finished.promise.catch(() => undefined);
  return tracker;
}

function rejectTracker(tracker: Tracker, reason: unknown): void {
  const failure = reason as Error;
  tracker.committed.reject(failure);
  tracker.finished.reject(failure);
}

/** Calls at once, and turns an exception into a rejection. */
function call(handler: () => unknown): Promise<unknown> {
  return new Promise((resolve) => {
    resolve(handler());
  });
}

function withoutHash(url: URL): string {
  return url.href.split("#")[0]!;
}

function error(name: string): DOMException {
  return new DOMException(`Fake navigation: ${name}`, name);
}
