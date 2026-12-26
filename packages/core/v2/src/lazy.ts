import type { LazyComponent } from "./types";

/** `Symbol.for`, so it works across duplicate copies of the package. */
const LAZY = Symbol.for("isorouter.lazy");

/** Loads the `default` export of a module when a route first needs it. */
export function lazy<C>(
  loader: () => Promise<{ default: C }>,
): LazyComponent<C> {
  let pending: Promise<C> | undefined;

  const load = async (): Promise<C> => {
    const component = (await loader()).default;
    if (component === undefined)
      throw new Error("[isorouter] A lazy module has no default export");
    return (marker.resolved = component);
  };

  const marker = {
    [LAZY]: true,
    resolved: undefined as C | undefined,
    load: () =>
      (pending ??= load().catch((error: unknown) => {
        pending = undefined; // The next navigation tries again.
        throw error;
      })),
  };
  return marker;
}

export function isLazy(value: unknown): value is LazyComponent<unknown> {
  return typeof value === "object" && value !== null && LAZY in value;
}
