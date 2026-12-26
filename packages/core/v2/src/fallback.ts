/**
 * Everything the router needs only because `precommitHandler` may be missing:
 * Safari 26.2 to 27.2, polyfills, and events that cannot be cancelled. Then the
 * guards run after the URL has changed, and a block has to undo that.
 */

export interface Origin {
  key: string;
  url: string;
  state: unknown;
}

/** Marks the router's own restoring navigation. */
class Restore {
  constructor(readonly isWanted: () => boolean) {}
}

export function canPrecommit(event: NavigateEvent): boolean {
  return event.cancelable && "NavigationPrecommitController" in globalThis;
}

/** The current entry, read before the browser commits. */
export function currentOrigin(): Origin | null {
  const entry = globalThis.navigation.currentEntry;
  return entry?.url
    ? { key: entry.key, url: entry.url, state: entry.getState() }
    : null;
}

/** Brings the browser back to `origin`. */
export async function restore(
  { key, url, state }: Origin,
  isWanted: () => boolean,
): Promise<void> {
  const { navigation } = globalThis;
  const info = new Restore(isWanted);
  const canTraverse =
    navigation.currentEntry?.key !== key &&
    navigation.entries().some((entry) => entry.key === key);
  // A replace or reload reused the entry, so its old content is written back.
  const { committed, finished } = canTraverse
    ? navigation.traverseTo(key, { info })
    : navigation.navigate(url, { history: "replace", state, info });
  finished?.catch(() => undefined);
  await committed;
}

/** Handles the restoring navigation. Returns false for any other event. */
export function handleRestore(event: NavigateEvent): boolean {
  const info: unknown = event.info;
  if (!(info instanceof Restore)) return false;
  // The page on screen never changed, so scroll and focus must stay.
  if (info.isWanted())
    event.intercept({ scroll: "manual", focusReset: "manual" });
  else event.preventDefault();
  return true;
}
