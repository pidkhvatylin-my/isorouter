---
"@isorouter/core": patch
"@isorouter/react": patch
"@isorouter/vue": patch
"@isorouter/svelte": patch
---

Keep the session history intact when a `beforeLoad` guard returns `false`.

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
