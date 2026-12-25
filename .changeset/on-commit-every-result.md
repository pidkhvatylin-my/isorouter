---
"@isorouter/core": major
"@isorouter/react": major
"@isorouter/vue": major
"@isorouter/svelte": major
---

Call `onCommit` for every navigation that ends with a result, not only for
successful ones.

`onCommit` now also runs when the snapshot's `status` is `not-found`, `error`,
or `blocked` (a guard blocked the first load). Before, a page title set in
`onCommit` stayed on the old page's value when the next URL matched no route.
`snapshot.metadata` is `{}` in these cases, so give the title a fallback:

```ts
const router = createCoreRouter(routes, {
  onCommit: (snapshot) => {
    document.title = snapshot.metadata.title ?? "My app";
  },
});
```

If your `onCommit` should only see pages that loaded, return early:

```ts
onCommit: (snapshot) => {
  if (snapshot.status !== "idle") return;
  trackPageView(snapshot.url);
};
```

It still does not run for aborted navigations, or when a blocked navigation
returns to the page that was already open. A redirect calls it once, for the
target page. For errors, `onError` runs as well, after `onCommit`.
