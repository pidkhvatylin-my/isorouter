---
"@isorouter/core": major
"@isorouter/react": major
"@isorouter/vue": major
"@isorouter/svelte": major
---

Rank sibling routes segment by segment, left to right, instead of by the sum of
their segments' weights.

The order at each segment is static, then `:param`, then end of path, then `*`.
The first difference decides, and full ties still fall back to declaration
order. Index routes still rank first.

Some URLs can now match a different route:

| URL          | Siblings                         | Before     | Now       |
| ------------ | -------------------------------- | ---------- | --------- |
| `/files/1/2` | `:a/:b/:c`, `files/*`            | `:a/:b/:c` | `files/*` |
| `/x/b/c`     | `:a/:b/:c`, `x` with child `b/c` | `:a/:b/:c` | `x`       |
| `/a/b/c`     | `:x/b/c`, `a/:y/:z`              | `:x/b/c`   | `a/:y/:z` |
| `/a/b`       | `:x/b`, `a/:y`                   | first wins | `a/:y`    |
| `/`          | `*` declared before `/`          | `*`        | `/`       |

To migrate, look for siblings where a param comes before a static segment, such
as `:x/b/c`. If such a route must win over `a/:y/:z`, add the exact path
(`a/b/c`) as its own route. A `*` route no longer has to be declared last.
