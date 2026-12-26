import type { Params, RouterSnapshot } from "./types";

export interface State<C> {
  /** What subscribers see. */
  readonly snapshot: RouterSnapshot<C>;
  /** The last result: the page to return to when a navigation is cancelled. */
  readonly settled: RouterSnapshot<C>;
  /** False until the first result. */
  readonly loaded: boolean;
}

export type StateEvent<C> =
  | { type: "start" }
  | { type: "loading"; components: C[]; params: Params; url: URL }
  | { type: "settle"; snapshot: RouterSnapshot<C> }
  | { type: "cancel" }
  | { type: "move"; url: URL };

/** Shared by every snapshot without metadata, hence frozen. */
export const NO_METADATA = Object.freeze({});

export function initialState<C>(url: URL): State<C> {
  const snapshot: RouterSnapshot<C> = {
    components: [],
    params: {},
    url,
    status: "idle",
    error: undefined,
    metadata: NO_METADATA,
  };
  return { snapshot, settled: snapshot, loaded: false };
}

export function transition<C>(state: State<C>, event: StateEvent<C>): State<C> {
  const { snapshot, settled } = state;
  switch (event.type) {
    case "start":
      if (snapshot.status === "navigating") return state;
      return { ...state, snapshot: { ...snapshot, status: "navigating" } };
    case "loading": {
      const { components, params, url } = event;
      return {
        ...state,
        snapshot: {
          ...snapshot,
          components,
          params,
          url,
          status: "navigating",
        },
      };
    }
    case "settle":
      return {
        snapshot: event.snapshot,
        settled: event.snapshot,
        loaded: true,
      };
    case "cancel":
      return { ...state, snapshot: settled };
    case "move": {
      const moved = { ...settled, url: event.url };
      return {
        ...state,
        settled: moved,
        snapshot:
          snapshot === settled ? moved : { ...snapshot, url: event.url },
      };
    }
  }
}
