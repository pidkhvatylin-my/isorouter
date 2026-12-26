import type { Params, RouteConfig } from "./types";

export interface Match<C> {
  /** The matched routes, root to leaf. */
  chain: readonly RouteConfig<C>[];
  params: Params;
}

interface Candidate<C> {
  chain: readonly RouteConfig<C>[];
  route: RouteConfig<C>;
  pattern: string[];
}

/** The decoded segments of a URL path. */
export function segmentsOf(pathname: string): string[] {
  return split(pathname).map(decode);
}

/** Extra slashes do not matter. */
function split(path: string): string[] {
  return path.split("/").filter(Boolean);
}

/** Throws for a config that can never work. */
export function validateRoutes(routes: readonly RouteConfig[]): void {
  for (const { index, path = "", children = [] } of routes) {
    if (index) continue;
    const splat = split(path).indexOf("*");
    if (splat >= 0 && (splat < split(path).length - 1 || children.length > 0))
      throw new Error(`[isorouter] "*" must come last in the path "${path}"`);
    validateRoutes(children);
  }
}

export function matchRoutes<C>(
  routes: readonly RouteConfig<C>[],
  pathname: string,
): Match<C> | null {
  return matchLevel(routes, segmentsOf(pathname));
}

function matchLevel<C>(
  routes: readonly RouteConfig<C>[],
  segments: string[],
): Match<C> | null {
  for (const candidate of expand(routes).sort(byRank)) {
    const { chain, route, pattern } = candidate;
    const params = matchPattern(pattern, segments);
    if (!params) continue;
    const rest = restOf(pattern, segments);
    const child =
      route.children && !route.index && matchLevel(route.children, rest);
    if (child)
      return {
        chain: [...chain, ...child.chain],
        params: { ...params, ...child.params },
      };
    if (rest.length === 0) return { chain, params };
  }
  return null;
}

/** The chain that ends with the layout whose `notFound` screen to show. */
export function matchNotFound<C>(
  routes: readonly RouteConfig<C>[],
  pathname: string,
): Match<C> | null {
  return findNotFound(routes, segmentsOf(pathname));
}

function findNotFound<C>(
  routes: readonly RouteConfig<C>[],
  segments: string[],
): (Match<C> & { rest: number }) | null {
  let best: (Match<C> & { rest: number }) | null = null;
  for (const { chain, route, pattern } of routes.map(single).sort(byRank)) {
    const params = matchPattern(pattern, segments);
    if (!params || route.index || !route.children) continue;
    const rest = restOf(pattern, segments);
    const child = findNotFound(route.children, rest);
    const found = child
      ? {
          chain: [...chain, ...child.chain],
          params: { ...params, ...child.params },
          rest: child.rest,
        }
      : route.notFound !== undefined && { chain, params, rest: rest.length };
    if (found && (!best || found.rest < best.rest)) best = found;
  }
  return best;
}

function single<C>(route: RouteConfig<C>): Candidate<C> {
  const pattern = route.index ? [] : split(route.path ?? "");
  return { chain: [route], route, pattern };
}

/** Replaces pathless layouts by their children, so they do not affect rank. */
function expand<C>(routes: readonly RouteConfig<C>[]): Candidate<C>[] {
  return routes.flatMap((route) =>
    route.children && route.path === undefined && !route.index
      ? expand(route.children).map((candidate) => ({
          ...candidate,
          chain: [route, ...candidate.chain],
        }))
      : [single(route)],
  );
}

function byRank(a: Candidate<unknown>, b: Candidate<unknown>): number {
  if (a.route.index || b.route.index)
    return Number(b.route.index ?? false) - Number(a.route.index ?? false);
  const length = Math.max(a.pattern.length, b.pattern.length);
  for (let i = 0; i < length; i++) {
    const difference = rank(a.pattern[i]) - rank(b.pattern[i]);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Static, param, end of pattern, splat. */
function rank(segment: string | undefined): number {
  if (segment === undefined) return 2;
  if (segment === "*") return 3;
  return isParam(segment) ? 1 : 0;
}

function isParam(segment: string): boolean {
  return segment.startsWith(":") && segment.length > 1;
}

/** Matches the start of the segments. */
function matchPattern(pattern: string[], segments: string[]): Params | null {
  const params: Params = {};
  for (const [i, part] of pattern.entries()) {
    if (part === "*") {
      params["*"] = segments.slice(i).join("/");
      return params;
    }
    const segment = segments[i];
    if (segment === undefined) return null;
    if (isParam(part)) params[part.slice(1)] = segment;
    else if (part !== segment) return null;
  }
  return params;
}

function restOf(pattern: string[], segments: string[]): string[] {
  return pattern.at(-1) === "*" ? [] : segments.slice(pattern.length);
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
