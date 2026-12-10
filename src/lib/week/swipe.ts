/**
 * Changing the week without the arrows (10 Dec 2026, Brennan: the arrows above
 * the hours are easy to miss). A two-finger sideways swipe on a trackpad, or
 * the left and right arrow keys, turn the page, the way photos flip. Nothing
 * new is drawn.
 *
 * One swipe is one week. A trackpad keeps sending sideways deltas for about a
 * second after the fingers lift (momentum), so a gesture is every event until
 * a quiet gap, and it turns at most one page.
 */

/** Sideways travel, in pixels of wheel delta, before a swipe counts. */
export const SWIPE_PX = 60;
/** A quiet gap this long ends the gesture; the next swipe can turn again. */
export const GESTURE_GAP_MS = 300;

export type SwipeState = { acc: number; lastT: number; fired: boolean };
export const swipeStart: SwipeState = { acc: 0, lastT: -Infinity, fired: false };

export type WheelIn = {
  dx: number;
  dy: number;
  t: number;
  /** The week grid can still scroll that way (a narrow window): let it scroll. */
  canScrollLeft: boolean;
  canScrollRight: boolean;
};

export type WheelOut = {
  state: SwipeState;
  /** -1 previous week, 1 next week, 0 nothing. */
  step: -1 | 0 | 1;
  /** Ours: stop the browser using it (Chrome on a Mac swipes Back on it). */
  consume: boolean;
};

export function wheelPage(prev: SwipeState, e: WheelIn): WheelOut {
  // Up and down is the hours scrolling; a mostly vertical swipe is not ours.
  if (Math.abs(e.dx) <= Math.abs(e.dy) * 1.5 || e.dx === 0) return { state: prev, step: 0, consume: false };
  const right = e.dx > 0;
  // A grid wider than the window scrolls sideways first; the page turns only
  // once it is at that edge.
  if (right ? e.canScrollRight : e.canScrollLeft) return { state: { ...swipeStart, lastT: e.t }, step: 0, consume: false };
  const fresh = e.t - prev.lastT > GESTURE_GAP_MS;
  const acc = (fresh ? 0 : prev.acc) + e.dx;
  const fired = fresh ? false : prev.fired;
  if (!fired && Math.abs(acc) >= SWIPE_PX) {
    return { state: { acc, lastT: e.t, fired: true }, step: acc > 0 ? 1 : -1, consume: true };
  }
  return { state: { acc, lastT: e.t, fired }, step: 0, consume: true };
}

export type KeyIn = {
  key: string;
  alt: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  /** Typing in a field, or focus is on the map (its arrows pan it). */
  busy: boolean;
};

/** -1 / 1 for a bare left / right arrow; 0 for anything else. */
export function arrowKeyPage(e: KeyIn): -1 | 0 | 1 {
  if (e.busy || e.alt || e.ctrl || e.meta || e.shift) return 0;
  if (e.key === "ArrowLeft") return -1;
  if (e.key === "ArrowRight") return 1;
  return 0;
}

/** The next page, kept inside the journey. */
export function turnPage(page: number, step: number, weeks: number): number {
  return Math.max(0, Math.min(weeks - 1, page + step));
}
