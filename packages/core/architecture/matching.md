# Matching

Source: `src/matcher.ts`.

## Purpose

`matchRoutes(routes, pathname)` returns the matched chain, root to leaf, with
merged params, or `null`.

## Flow

1. `segments` splits the pathname on `/` and drops empty parts.
2. `matchLevel` sorts the siblings of one level by `specificity`, highest first.
   The sort is stable, so equal scores keep declaration order.
3. `matchSegments` matches a route's own segments against the head of the path.
4. If the route has children, `matchLevel` recurses with the rest. If no child
   matches, the route matches alone when its path is fully consumed; otherwise
   the next sibling is tried.

## Ranking

`specificity` **adds up** the weights of a route's segments: static 10, param 4,
splat 0. An index route always ranks first (`INDEX_SCORE`).

Segments are not compared position by position. Between patterns of the same
length without splats, the one with more static segments wins, wherever they
are: for `/a/b/c`, `:x/b/c` (24) beats `a/:y/:z` (18). With different lengths or
splats, a param route can beat a static one. See Known issues.

## Invariants

- Never throws. Malformed percent-encoding falls back to the raw text
  (`safeDecode`).
- Case-sensitive. Leading, trailing and repeated slashes are ignored on both
  sides.
- Ranking is per level. A route's children do not affect its rank.
- `params["*"]` holds the decoded rest of the path, or `""` when nothing is left.

## Edge cases

- **Encoding.** URL segments are decoded before comparison. A route written as
  `café` matches `/caf%C3%A9`; a route written as `caf%C3%A9` never matches.
- **Duplicate params.** The later one wins, and a child's overrides its parent's.
- **Pathless routes** pass the whole path to their children.
- **Nested `*`** also matches the layout's own URL when there is no index route.
- **Children under a splat** receive an empty rest, so a child with a static path
  never matches and the parent matches alone.

## Known issues

These are how the code behaves today. Do not describe them as intended, and do
not fix them as a side effect of other work.

- **Long param routes outrank static + splat.** For `/files/1/2`, `:a/:b/:c`
  (12) beats `files/*` (10), regardless of order.
- **Score-0 ties.** `*`, `/` and pathless routes all score 0, so order decides.
  A `*` declared first shadows `/` and every pathless layout after it. A pathless
  layout without an index route, declared before `/`, matches `/` alone, so the
  `/` route never renders.
- **Pathless layouts rank low.** A sibling `:id` beats a pathless layout that
  contains a static `about`.
- **Splat in the middle.** `a/*/b` matches everything under `/a` and ignores
  `b`, yet `b` still adds 10, so it outranks `a/:x`.

## Tests

`test/unit/matcher/basic.test.ts`:

- "prefers a static segment over a dynamic one, regardless of order"
- "breaks ties between equally-specific routes by source order"
- "treats a route with no path as a transparent layout, passing the full path to its children"
- "matches a parent alone when no child matches but its own path is fully consumed"
- "catches unmatched paths inside a nested route subtree"

`test/unit/matcher/edge-cases.test.ts`:

- "prefers the route with more static segments at equal depth"
- "lets a later duplicate param name overwrite the earlier one"
- "rejects a case-mismatched static segment"

`test/unit/matcher/property.test.ts` (fast-check):

- "never throws, terminates, and returns null or a well-formed match"

`test/unit/matcher/stress.test.ts` runs a table of hostile inputs.

Untested: everything under Known issues, encoded route text, duplicate params
between parent and child, a nested `*` at the layout's own URL.
