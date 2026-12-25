# @isorouter/vue

## 1.3.0

### Minor Changes

- [#55](https://github.com/pidkhvatylin-my/isorouter/pull/55) [`4a60589`](https://github.com/pidkhvatylin-my/isorouter/commit/4a6058965b713a4513fe5226200ee029ad203ae2) Thanks [@pidkhvatylin-my](https://github.com/pidkhvatylin-my)! - Fix an endless loop when a `beforeLoad` guard returns `false` on the first load.

  There is no earlier page to go back to in that case, so the router kept
  restoring the blocked URL and running the guard again. It now runs the guard
  once, keeps the URL and reports the new `status: "blocked"` with no components.

  The adapters can render that state, next to `notFound`: a `blocked` prop on
  React's `<Router>`, a `blocked` slot on Vue's `<RouterView>` and a `blocked`
  snippet on Svelte's `<Router>`. Without it, `loading` is shown.

  If you switch over every `RouterStatus` value in TypeScript, add a case for
  `"blocked"`.

### Patch Changes

- [#55](https://github.com/pidkhvatylin-my/isorouter/pull/55) [`4a60589`](https://github.com/pidkhvatylin-my/isorouter/commit/4a6058965b713a4513fe5226200ee029ad203ae2) Thanks [@pidkhvatylin-my](https://github.com/pidkhvatylin-my)! - Keep the session history intact when a `beforeLoad` guard returns `false`.

  Blocking used to overwrite the entry the browser had just moved to. Going back
  from `/c` to a blocked `/b` turned `/a, /b, /c` into `/a, /c, /c`, and a blocked
  link click left a duplicate of the current page. The router now returns to the
  original entry, and restores the URL and state after a blocked `replace`.

  - The page that stays on screen is not committed again, so its guards and
    `onCommit` no longer run after a block. This also fixes an endless loop when
    that page's own guard had started to return `false`.
  - After a blocked link click, the blocked URL remains as the forward entry.
  - If the first page was still loading when the other navigation was blocked, the
    router returns to it and loads it.

- Updated dependencies [[`4a60589`](https://github.com/pidkhvatylin-my/isorouter/commit/4a6058965b713a4513fe5226200ee029ad203ae2), [`4a60589`](https://github.com/pidkhvatylin-my/isorouter/commit/4a6058965b713a4513fe5226200ee029ad203ae2)]:
  - @isorouter/core@1.3.0

## 1.2.1

### Patch Changes

- [#25](https://github.com/pidkhvatylin-my/isorouter/pull/25) [`af11d39`](https://github.com/pidkhvatylin-my/isorouter/commit/af11d39b3cfc530ce90594339cbeef27c30db7ff) Thanks [@pidkhvatylin-my](https://github.com/pidkhvatylin-my)! - fix(core): let a sibling root/pathless route win over a same-level `*` splat

  `SEGMENT_SCORE.splat` was `1`, giving `path: "*"` a specificity of 1 — higher
  than `path: "/"`, `path: ""`, or a pathless layout, which all score 0. The
  descending-specificity sort therefore placed the splat first, so a top-level
  catch-all (`{ path: "*" }`) swallowed the home route and a subtree `*` shadowed
  its layout's index/empty route. The documented behaviour — "static > `:param` >
  `*`, ties broken by declaration order" — never held for splats against
  zero-segment siblings.

  Lower `splat` to `0` so it ties with zero-segment routes and the stable sort
  falls back to declaration order. Declaring an explicit `/` (or any matching
  route) before the `*` now resolves correctly; the `*` only matches when nothing
  above it does. Multi-segment splats (`a/*`) and splat-vs-splat ordering are
  unaffected.

- Updated dependencies [[`af11d39`](https://github.com/pidkhvatylin-my/isorouter/commit/af11d39b3cfc530ce90594339cbeef27c30db7ff)]:
  - @isorouter/core@1.2.1

## 1.2.0

### Minor Changes

- [#21](https://github.com/pidkhvatylin-my/isorouter/pull/21) [`f783dd0`](https://github.com/pidkhvatylin-my/isorouter/commit/f783dd0ba04eed3413f1d1f71812a16c9af76902) Thanks [@pidkhvatylin-my](https://github.com/pidkhvatylin-my)! - Add `Register` interface and `RegisteredRouter` type for module augmentation.

  Users can now declare the router type once and get precise `navigate()` types everywhere — including in `useRouter()` and `useNavigate()` across package boundaries:

  ```ts
  import { createRouter } from "@isorouter/vue";

  export const router = createRouter([
    { path: "/", component: Home },
    { path: "/about", component: About },
  ] as const);

  declare module "@isorouter/vue" {
    interface Register {
      router: typeof router;
    }
  }
  ```

  Without augmentation, `useRouter()` returns `AnyVueRouter` (same behaviour as before). With augmentation, it returns the precise `Router<T>` so `router.navigate("/about")` type-checks and invalid paths are rejected at compile time.

  Also renames `VueRouter` → `AnyVueRouter` for consistency with `@isorouter/react` and `@isorouter/svelte`, and moves `VueComponentType` / `AnyVueRouter` to a dedicated `types.ts` — both are still re-exported from the package root, so no import paths need changing.

### Patch Changes

- Updated dependencies [[`f783dd0`](https://github.com/pidkhvatylin-my/isorouter/commit/f783dd0ba04eed3413f1d1f71812a16c9af76902)]:
  - @isorouter/core@1.2.0

## 1.1.2

### Patch Changes

- [#18](https://github.com/pidkhvatylin-my/isorouter/pull/18) [`afd7194`](https://github.com/pidkhvatylin-my/isorouter/commit/afd7194870079632852253c2203582e71cdee86b) Thanks [@pidkhvatylin-my](https://github.com/pidkhvatylin-my)! - fix(core): harden normalizePath against ReDoS (CodeQL js/polynomial-redos)

  Replace the `/\/+$/` regex in `normalizePath` with a linear index-scan. The
  regex was quadratic on slash-heavy strings that don't reach end-of-string —
  reachable via `URL.pathname` (which does not collapse slashes) in both
  `isActive` callers.

- Updated dependencies [[`afd7194`](https://github.com/pidkhvatylin-my/isorouter/commit/afd7194870079632852253c2203582e71cdee86b)]:
  - @isorouter/core@1.1.2

## 1.1.1

### Patch Changes

- [#15](https://github.com/pidkhvatylin-my/isorouter/pull/15) [`791bb2a`](https://github.com/pidkhvatylin-my/isorouter/commit/791bb2aee706f33e0c0b8db07b56427f103156c9) Thanks [@pidkhvatylin-my](https://github.com/pidkhvatylin-my)! - Restrict `beforeLoad` guard redirects to same-origin targets, closing an
  open-redirect. When a guard returns a string, the router now resolves it against
  the current URL and throws if the result is cross-origin (including
  protocol-relative `//host` and `javascript:` URLs) instead of navigating — the
  snapshot moves to `status: "error"` / `onError` rather than sending visitors to an
  external site (e.g. via a user-derived `?next=` param). Same-origin and relative
  redirects are unchanged. The framework adapters are republished so the fix ships
  in a fresh adapter release for consumers that pin the adapter packages.
- Updated dependencies [[`791bb2a`](https://github.com/pidkhvatylin-my/isorouter/commit/791bb2aee706f33e0c0b8db07b56427f103156c9)]:
  - @isorouter/core@1.1.1

## 1.0.0

### Major Changes

- Initial release. Vue 3 adapter for `@isorouter/core`: `<RouterView>`,
  `<Outlet>`, `<Link>`, and `useParams`/`useLocation`/`useNavigate`/`useRouter`
  composables, built on `shallowRef`.
