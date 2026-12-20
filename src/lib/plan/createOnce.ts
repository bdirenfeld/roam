// "Plan it for me" arrives as ?create=<tap>. Next's router can put that back in
// the address (router.refresh after Undo) and Back can return to it, so each tap
// starts a plan only once in this tab (19 Dec 2026, live test). Each tap carries
// its own value (createTap), so a second tap after Undo still plans: keying on
// the journey alone made the phone's card do nothing after an Undo.
type Store = Pick<Storage, "getItem" | "setItem">;

export function createTap(): string {
  return Date.now().toString(36);
}

export function takeCreateFlag(tripId: string, search: string, store: Store | null): boolean {
  const tap = new URLSearchParams(search).get("create");
  if (!tap || tap === "0") return false;
  const key = `roam:create-done:${tripId}:${tap}`;
  try {
    if (store?.getItem(key)) return false;
    store?.setItem(key, "1");
  } catch { /* private mode: still plan once */ }
  return true;
}
