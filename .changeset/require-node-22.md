---
"@isorouter/core": major
"@isorouter/react": major
"@isorouter/vue": major
"@isorouter/svelte": major
---

Drop Node 20. The supported range in `engines` is now `>=22.13.0`; it was
`^20.19.0 || >=22.12.0`.

This affects the Node version you install and build with, not the browsers your
app runs in. The packages' code and API do not change. On an older Node version
npm prints an `EBADENGINE` warning, or fails if `engine-strict` is set. To
migrate, upgrade Node to 22.13 or later.
