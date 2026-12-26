import { describe, expect, test } from "vitest";
import { initialState, transition } from "#src/machine";
import type { State, StateEvent } from "#src/machine";
import type { RouterSnapshot, RouterStatus } from "#src/types";

const url = new URL("http://localhost/a");
const next = new URL("http://localhost/b");

const snapshot = (status: RouterStatus): RouterSnapshot<string> => ({
  components: ["A"],
  params: { id: "1" },
  url,
  status,
  error: undefined,
  metadata: {},
});

const results: RouterStatus[] = ["idle", "not-found", "blocked", "error"];

/** A settled state and a navigating one, for every kind of last result. */
const states = results.flatMap((status): [string, State<string>][] => {
  const settled = snapshot(status);
  return [
    [status, { snapshot: settled, settled, loaded: true }],
    [
      `navigating after ${status}`,
      { snapshot: snapshot("navigating"), settled, loaded: true },
    ],
  ];
});

const events: StateEvent<string>[] = [
  { type: "start" },
  { type: "loading", components: ["Spinner"], params: {}, url: next },
  { type: "settle", snapshot: { ...snapshot("idle"), url: next } },
  { type: "cancel" },
  { type: "move", url: next },
];

test("LIF-4 starts idle and not loaded", () => {
  const state = initialState(url);
  expect(state.snapshot).toBe(state.settled);
  expect(state.loaded).toBe(false);
  expect(state.snapshot).toEqual({
    components: [],
    params: {},
    url,
    status: "idle",
    error: undefined,
    metadata: {},
  });
});

describe.each(states)("LIF-4 from %s", (_name, state) => {
  test("start changes only the status", () => {
    const { snapshot, settled } = transition(state, { type: "start" });
    expect(snapshot).toEqual({ ...state.snapshot, status: "navigating" });
    expect(settled).toBe(state.settled);
    if (state.snapshot.status === "navigating")
      expect(snapshot).toBe(state.snapshot);
  });

  test("loading shows a screen and keeps the last result", () => {
    const after = transition(state, events[1]!);
    expect(after.snapshot).toMatchObject({
      components: ["Spinner"],
      params: {},
      url: next,
      status: "navigating",
    });
    expect(after.settled).toBe(state.settled);
  });

  test("settle and cancel always leave navigating", () => {
    const settled = transition(state, events[2]!);
    expect(settled.snapshot).toBe(settled.settled);
    expect(settled.snapshot.url).toBe(next);
    const cancelled = transition(state, { type: "cancel" });
    expect(cancelled.snapshot).toBe(state.settled);
  });

  test("move changes only the URLs", () => {
    const after = transition(state, { type: "move", url: next });
    expect(after.snapshot).toEqual({ ...state.snapshot, url: next });
    expect(after.settled).toEqual({ ...state.settled, url: next });
    expect(after.snapshot === after.settled).toBe(
      state.snapshot === state.settled,
    );
  });

  test("never mutates", () => {
    const copy = structuredClone({
      ...state,
      snapshot: { ...state.snapshot, url: "" },
      settled: { ...state.settled, url: "" },
    });
    for (const event of events) transition(state, event);
    expect({
      ...state,
      snapshot: { ...state.snapshot, url: "" },
      settled: { ...state.settled, url: "" },
    }).toEqual(copy);
  });
});
