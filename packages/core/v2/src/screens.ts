import { isLazy } from "./lazy";
import type { MetadataContext, RouteConfig, RouteMetadata } from "./types";

type Chain<C> = readonly RouteConfig<C>[];

export interface Screen<C> {
  /** How many routes of the chain stay above the screen. */
  keep: number;
  component: C;
}

/** Finds the nearest screen, from the route where work stopped to the root. */
export function findScreen<C>(
  chain: Chain<C>,
  at: number,
  kind: "loading" | "error",
): Screen<C> | null {
  for (let i = at; i >= 0; i--) {
    const component = chain[i]?.[kind];
    // The route that stopped is replaced; a route above it stays as a layout.
    if (component !== undefined)
      return { keep: i === at ? i : i + 1, component };
  }
  return null;
}

/** Index of the first route whose component is not loaded yet, or -1. */
export function firstUnloaded(chain: Chain<unknown>): number {
  return chain.findIndex(
    ({ component }) => isLazy(component) && component.resolved === undefined,
  );
}

/** Loads the chain in parallel. Returns the failure nearest to the root. */
export async function loadComponents(
  chain: Chain<unknown>,
): Promise<{ at: number; error: unknown } | null> {
  const results = await Promise.allSettled(
    chain.map(({ component }) =>
      isLazy(component) ? component.load() : Promise.resolve(),
    ),
  );
  for (const [at, result] of results.entries())
    if (result.status === "rejected") return { at, error: result.reason };
  return null;
}

export function resolveComponents<C>(chain: Chain<C>): C[] {
  return chain
    .map(({ component }) =>
      isLazy(component) ? component.resolved : component,
    )
    .filter((component) => component !== undefined);
}

export function buildMetadata(
  { metadata }: RouteConfig,
  context: MetadataContext,
): Partial<RouteMetadata> {
  const value: unknown =
    typeof metadata === "function"
      ? (metadata as (context: MetadataContext) => unknown)(context)
      : metadata;
  if (value === undefined || value === null) return {};
  if (value instanceof Promise) value.catch(() => undefined);
  if (
    typeof value !== "object" ||
    Array.isArray(value) ||
    value instanceof Promise
  )
    throw new TypeError("[isorouter] Route metadata must be a plain object");
  return value;
}
