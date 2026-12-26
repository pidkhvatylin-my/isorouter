/** The URL in the address bar. */
export function currentUrl(): string {
  return (
    (globalThis.navigation as Navigation | undefined)?.currentEntry?.url ??
    (globalThis.location as Location | undefined)?.href ??
    "http://localhost/"
  );
}

/** Same URL apart from the hash. */
export function isSamePage(a: URL, b: URL): boolean {
  return withoutHash(a) === withoutHash(b);
}

function withoutHash(url: URL): string {
  return url.origin + url.pathname + url.search;
}

/** True if the router should handle this navigation. */
export function isOwned(event: NavigateEvent): boolean {
  return (
    event.canIntercept &&
    !event.defaultPrevented &&
    // An empty string is a download too. The polyfill leaves out the property.
    (event.downloadRequest ?? null) === null &&
    // Set only for POST forms.
    !event.formData
  );
}

/** Resolves what a guard returned. Never leaves the origin. */
export function resolveRedirect(target: string, base: URL): URL {
  const url = new URL(target, base);
  if (url.origin !== base.origin)
    throw new Error(`[isorouter] Redirect to another origin: "${target}"`);
  return url;
}
