---
paths:
  - "packages/vue/**"
  - "demos/vue/**"
  - "docs/**/vue.md"
---

# Vue rules

- Components in `packages/vue/src` are `.ts` files using `defineComponent` and
  `h`. The build has no SFC compiler, so do not add `.vue` files there.
- Hold snapshots in `shallowRef`, never `ref` or `reactive`. A deep proxy breaks
  the core's `#private` members and snapshot identity.
- Composables that subscribe clean up with `onScopeDispose`.
- `provide`/`inject` keys are typed `InjectionKey` symbols in
  `packages/vue/src/context.ts`. A component cannot inject what it provides
  itself, so `RouterView` subscribes directly.
- Read `props` inside `computed` or the render function so they stay reactive.

## Names that are easy to get wrong

- The root component is `RouterView`, not `Router`.
- The active class prop is `activeClass`. React uses `activeClassName`.
- Fallbacks are slots: `notFound`, `loading`, and `error` with `{ error }`.
- `useParams`, `useLocation` and `useMetadata` return a `ComputedRef`, and
  `useRouterState` a `ShallowRef`. Read `.value` in script code.
