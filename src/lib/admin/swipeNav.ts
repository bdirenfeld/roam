/**
 * Swiping between the admin's menus on a phone (29 Dec 2026). A swipe moves along the second row of lists
 * (Needs help, Upcoming, Past…); at its end the next swipe carries on to the next tab in the dark bar.
 * A screen with no second row goes straight to the next tab. Nothing goes round: the ends stop.
 */
export type SwipeTo = { list: string } | { tab: string } | null;

/** by: 1 = swiped left (go on), -1 = swiped right (go back). lists: the second row in order, with the one showing. */
export function swipeTo(by: 1 | -1, tab: string, tabs: readonly string[], lists: readonly { k: string; on: boolean }[]): SwipeTo {
  const at = lists.findIndex((l) => l.on), next = lists[at + by];
  if (at >= 0 && next) return { list: next.k };
  const t = tabs[tabs.indexOf(tab) + by];
  return t ? { tab: t } : null;
}

/** A swipe that began on something with its own sideways job is left to it: a window, an open message, a typing box, a row that scrolls sideways. */
export function ownsSwipe(el: Element | null, root: Element | null): boolean {
  if (!el) return false;
  if (el.closest(".over, .g-sheet, .g-rp, .g-cmp, input, textarea, select")) return true;
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  return false;
}
