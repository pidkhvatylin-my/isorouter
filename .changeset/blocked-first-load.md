---
"@isorouter/core": minor
"@isorouter/react": minor
"@isorouter/vue": minor
"@isorouter/svelte": minor
---

Fix an endless loop when a `beforeLoad` guard returns `false` on the first load.

There is no earlier page to go back to in that case, so the router kept
restoring the blocked URL and running the guard again. It now runs the guard
once, keeps the URL and reports the new `status: "blocked"` with no components.

The adapters can render that state, next to `notFound`: a `blocked` prop on
React's `<Router>`, a `blocked` slot on Vue's `<RouterView>` and a `blocked`
snippet on Svelte's `<Router>`. Without it, `loading` is shown.

If you switch over every `RouterStatus` value in TypeScript, add a case for
`"blocked"`.
