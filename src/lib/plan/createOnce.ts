// "Plan it for me" arrives as ?create=1. Next's router can put that back in the
// address (router.refresh after Undo) and Back can return to it, so the flag starts
// a plan only the first time per journey in this tab (19 Dec 2026, live test).
type Store = Pick<Storage, "getItem" | "setItem">;

export function takeCreateFlag(tripId: string, search: string, store: Store | null): boolean {
  if (new URLSearchParams(search).get("create") !== "1") return false;
  const key = `roam:create-done:${tripId}`;
  try {
    if (store?.getItem(key)) return false;
    store?.setItem(key, "1");
  } catch { /* private mode: still plan once */ }
  return true;
}
