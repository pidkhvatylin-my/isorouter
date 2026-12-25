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

| URL                     | Siblings                                      | Before            | Now               |
| ----------------------- | --------------------------------------------- | ----------------- | ----------------- |
| `/files/1/2`            | `:a/:b/:c`, `files/*`                         | `:a/:b/:c`        | `files/*`         |
| `/x/b/c`                | `:a/:b/:c`, `x` with child `b/c`              | `:a/:b/:c`        | `x`               |
| `/a/b/c`                | `:x/b/c`, `a/:y/:z`                           | `:x/b/c`          | `a/:y/:z`         |
| `/a/b`                  | `:x/b`, `a/:y`                                | first wins        | `a/:y`            |
| `/`                     | `*` declared before `/`                       | `*`               | `/`               |
| `/dashboard/web/issues` | `:org/:repo/:tab`, `dashboard` with child `*` | `:org/:repo/:tab` | `dashboard` > `*` |

The last row fails silently: a page that used to open becomes the layout's
nested 404, with no error and `status: "idle"`.

A `*` route no longer has to be declared last.

## Migrating

Compare siblings left to right and stop at the first position where one has a
static segment and the other a param: `:x/b/c` next to `a/:y/:z`,
`:org/:repo/:tab` next to a `dashboard` layout, or `users/:id/:tab/:x` next to
`users/new/*`. When a URL matches both, the route with the static segment at
that position now wins.

To let the param route win again, wrap the static one in a group: a route with
`path: "/"`, `children` and no component. A group ranks below any sibling that
starts with a param or a static segment:

```ts
// Before: `/a/b/c` opened X with `params.x === "a"`
[
  { path: ":x/b/c", component: X },
  { path: "a/:y/:z", component: Y },
];

// After: the same result
[
  { path: ":x/b/c", component: X },
  { path: "/", children: [{ path: "a/:y/:z", component: Y }] },
];
```

Keep `path: "/"` on the group. Without a `path` it matches the same URLs, but
its children drop out of the typed `navigate` and `href` targets. The group also
matches `/` itself and renders nothing there, so declare your home route before
it.

The group ranks below **every** such sibling, not only the one you want to win.
With `:org/:repo` also present, a grouped `dashboard` loses
`/dashboard/settings` to it. In that case keep `dashboard` as it is and add a
more specific sibling, `dashboard/:repo/:tab`. That route has no `:org`, so
`params.org` is not set and the component must not rely on it.
