# Matching

Pure functions in `matcher.ts`. They never touch the browser.

```ts
interface Match<C> {
  chain: readonly RouteConfig<C>[]; // root to leaf
  params: Params;
}

/** Splits the path of a URL and decodes the segments. */
function segmentsOf(pathname: string): string[];

/** Throws for a config that can never work. Called by the Router constructor. */
function validateRoutes(routes: readonly RouteConfig[]): void;

function matchRoutes<C>(
  routes: readonly RouteConfig<C>[],
  pathname: string,
): Match<C> | null;

/** The chain that ends with the layout whose `notFound` screen to show. */
function matchNotFound<C>(
  routes: readonly RouteConfig<C>[],
  pathname: string,
): Match<C> | null;
```

## Patterns

- Split a path on `/` and drop empty parts. So leading, trailing and repeated
  slashes never matter, in the pattern or in the URL.
- URL segments are percent-decoded one by one, after splitting. If decoding fails,
  use the raw segment. Pattern segments are not decoded.
- A pattern segment is a **splat** if it is exactly `*`, a **param** if it starts
  with `:` and has a name after it, and otherwise **static**.
- A static segment matches the same text, case-sensitively. A param matches any one
  segment. A splat matches all remaining segments, also none.
- Params hold decoded text. `params["*"]` is the remaining decoded segments joined
  with `/`, or `""`.
- A route without `path`, `index` and `children` has an empty pattern, like `/`. A
  route with an empty `children` array counts as having children.
- A pattern is matched against the start of the URL segments. What is left over is
  the **rest**.
- An index route has an empty pattern. Its `path` and `children` are ignored.

## `matchRoutes`

To match one level, given its routes and the URL segments that are left:

1. **Expand** the level into candidates. A pathless layout is replaced by the
   candidates of its `children`, recursively, each with the layout at the front of
   its chain. Any other route is one candidate, with a chain of just itself. Keep
   declaration order.
2. **Sort** the candidates by rank, below. The sort is stable.
3. For each candidate, match the pattern of its last route. If it does not match,
   try the next.
4. If that route has `children` and is not an index route, match the next level with
   the rest. If it matches, the result is this chain followed by the child chain. A
   child's param replaces a parent's param of the same name.
5. If no child matched but the rest is empty, the result is this chain.
6. Otherwise try the next candidate. If there are none, the level does not match.

**Rank.** Index routes come first. Compare any other two candidates by the pattern
of their last route, segment by segment, left to right. At each position the order
is static, param, end of pattern, splat. The first difference decides. "End of
pattern" is what the shorter pattern has at a position where the longer one still
has a segment. If there is no difference, declaration order stays.

Only the route's own pattern counts, not its children's.

## `matchNotFound`

Used only when `matchRoutes` returns `null`. For one level:

1. Sort the routes by rank. A pathless layout counts as an empty pattern and is not
   expanded. Skip index routes and routes without `children`.
2. For each route whose pattern matches the start of the segments, find its result:
   the result of the next level with the rest, if there is one; otherwise the route
   itself, if it has a `notFound` screen; otherwise nothing.
3. Return the result that matched the most URL segments in total. On a tie, the
   first one in rank order wins. If there is none, return `null`.

## Requirements

- **MAT-1** Rank does not depend on declaration order; full ties do.
- **MAT-2** Params and splats are decoded; malformed encoding never throws.
- **MAT-3** Slashes at the ends and repeated slashes are ignored; case matters.
- **MAT-4** An index route matches exactly its parent's path.
- **MAT-5** A pathless layout is transparent: it changes neither which sibling wins
  nor what matches, and never matches on its own.
- **MAT-6** If a candidate matches but its children do not, the next candidate is
  tried.
- **MAT-7** A layout with a `path` matches alone when its path is fully consumed.
- **MAT-8** The Router constructor throws if a `*` is not the last segment of its
  pattern, or if a route with a `*` has `children`. The message names the
  route's own `path`. Index routes are not checked, as their `path` is ignored.
- **MAT-9** When a param name repeats, the later one wins.
- **MAT-10** Matching always ends and never throws, for any URL.
- **MAT-11** `matchNotFound` picks the deepest layout with a `notFound` screen whose
  pattern matches the start of the URL.

## Examples

| Routes (siblings, nesting shown with `>`) | URL                | Result                    |
| ----------------------------------------- | ------------------ | ------------------------- |
| `:id`, `about`                            | `/about`           | `about`                   |
| `*`, `/`                                  | `/`                | `/`                       |
| `files`, `files/*`                        | `/files`           | `files`                   |
| `files/*`                                 | `/files`           | `files/*`, `* = ""`       |
| `files/*`                                 | `/files/a%20b/c`   | `* = "a b/c"`             |
| `a/:x`, `:y/b`                            | `/a/b`             | `a/:x`                    |
| `:id`, pathless `>` `about`               | `/about`           | pathless `>` `about`      |
| pathless `>` `about`, `/`                 | `/`                | `/`                       |
| `users/:id` `>` `edit`, `users/*`         | `/users/1/zzz`     | `users/*`, `* = "1/zzz"`  |
| `a` `>` `b`, `a/:x`                       | `/a/b`             | `a/:x` (own pattern only) |
| `:id`                                     | `/%E0%A4%A`        | `id = "%E0%A4%A"`         |
| `users/:id` `>` `posts/:id`               | `/users/1/posts/2` | `id = "2"`                |
| `Home`                                    | `/home`            | no match                  |

`matchNotFound`, where `!` marks a layout with a `notFound` screen:

| Routes                                | URL              | Result           |
| ------------------------------------- | ---------------- | ---------------- |
| `dash!` `>` `stats`                   | `/dash/zzz`      | `dash`           |
| `dash!` `>` (`team/:id` `>` `edit`)   | `/dash/team/7/x` | `dash`           |
| pathless`!` `>` (`dash!` `>` `stats`) | `/dash/zzz`      | pathless, `dash` |
| pathless`!` `>` (`dash!` `>` `stats`) | `/zzz`           | pathless         |
| `dash!` `>` `stats`                   | `/zzz`           | `null`           |

## Do not

- Do not cache or mutate the route config.
- Do not build regular expressions from paths.
