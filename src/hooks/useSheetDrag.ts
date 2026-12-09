"use client";

import { useCallback, useRef } from "react";

/**
 * Drag a bottom sheet down to dismiss it, from anywhere on the sheet.
 *
 * Every sheet in Roam has a grab handle, and the handle turned out to be
 * decoration: the sheets built after CardBottomSheet drew one and bound no
 * gesture to it, so the only way out was a button. On a phone, pulling a sheet
 * down is how you close it — a handle you can't pull is a lie. Brennan asked
 * for this twice (Aug and Sep 2026): every sheet, the whole sheet.
 *
 * The numbers match CardBottomSheet exactly, so every sheet feels the same:
 * claim the gesture only when the content under the finger is already
 * scrolled to the top (otherwise a downward swipe means "scroll up"), lock the
 * axis after a little travel so a horizontal drag is left alone, and dismiss
 * past 120px.
 *
 * Which scroller? When the caller names one (`scrollRef`) that wins. Otherwise
 * the nearest scrollable ancestor of the touched element, inside the sheet, is
 * asked — so the handlers can sit on the sheet root even when the sheet holds
 * a header and a scrolling list, or hosts a screen that brings its own
 * scroller (Overlay). Falling back to the sheet's own scrollTop last.
 *
 * touchcancel matters. Android fires it readily — the scroller claims the
 * gesture, a second finger lands, the system interrupts — and without handling
 * it the inline transform written during the drag stays on the element with
 * `transition: none`, leaving the sheet frozen wherever the finger stopped and
 * never closing.
 */
const DISMISS_PX = 120;

/**
 * One swipe moves one sheet: the one under the finger (9 Dec 2026).
 *
 * A sheet opened from Settings (Bookings, Copy to new dates) sits inside the
 * Settings overlay, so its touches bubble up to the overlay's own drag too.
 * Pulling Bookings down closed Settings with it, and he lost his way back
 * ("you need a way back to the settings screen"). The innermost sheet handles
 * the touch first and claims it; every sheet further out sees the claim and
 * stays put.
 */
function claimed(e: React.TouchEvent): boolean {
  const n = e.nativeEvent as TouchEvent & { roamSheetClaimed?: boolean };
  if (n.roamSheetClaimed) return true;
  n.roamSheetClaimed = true;
  return false;
}

/** The touch began inside a sheet opened on top of this one (marked with
 *  NESTED_SHEET_ATTR): its backdrop, or a sheet with no drag of its own. */
function insideInnerSheet(e: React.TouchEvent, sheet: HTMLElement | null): boolean {
  const nested = (e.target as Element | null)?.closest?.('[data-overlay-nested="true"]');
  return !!(nested && sheet && nested !== sheet && sheet.contains(nested));
}
const AXIS_LOCK_PX = 8;

/** The nearest element between `from` and `stopAt` that actually scrolls vertically. */
function nearestScroller(from: Element | null, stopAt: HTMLElement | null): Element | null {
  let el: Element | null = from;
  while (el && el !== stopAt) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const oy = getComputedStyle(el).overflowY;
      if (oy === "auto" || oy === "scroll") return el;
    }
    el = el.parentElement;
  }
  return null;
}

export function useSheetDrag(
  onClose: () => void,
  /** The element that scrolls, when it isn't the sheet itself. CardBottomSheet
   *  scrolls an inner body under a pinned hero, so asking the sheet for its own
   *  scrollTop there would always read 0 and claim every downward swipe. */
  scrollRef?: React.RefObject<HTMLElement | null>,
  opts?: {
    /**
     * Ignore touches at md and up. For sheets that render as a centred modal on
     * desktop: an inline translate from a stray touch on a touch laptop would
     * clobber the md: centering transforms.
     */
    mobileOnly?: boolean;
  },
) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const startY = useRef(0);
  const startX = useRef(0);
  const axis = useRef<"pending" | "vertical" | "horizontal">("pending");
  const dragging = useRef(false);
  const startedAtTop = useRef(true);
  const mobileOnly = opts?.mobileOnly === true;

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (claimed(e) || insideInnerSheet(e, sheetRef.current)) {
      startedAtTop.current = false;
      dragging.current = false;
      return;
    }
    if (mobileOnly && typeof window !== "undefined" && window.innerWidth >= 768) {
      startedAtTop.current = false;
      return;
    }
    startX.current = e.touches[0].clientX;
    startY.current = e.touches[0].clientY;
    axis.current = "pending";
    dragging.current = false;
    // Mid-scroll, a downward swipe means "scroll up", not "close".
    const scroller =
      scrollRef?.current
      ?? nearestScroller(e.target as Element | null, sheetRef.current)
      ?? sheetRef.current;
    startedAtTop.current = (scroller?.scrollTop ?? 0) <= 0;
  }, [scrollRef, mobileOnly]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (claimed(e)) return;
    if (!sheetRef.current || !startedAtTop.current) return;
    const dx = e.touches[0].clientX - startX.current;
    const dy = e.touches[0].clientY - startY.current;

    if (axis.current === "pending") {
      if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        axis.current = "horizontal";
        return;
      }
      axis.current = "vertical";
      dragging.current = true;
    }
    if (axis.current !== "vertical" || !dragging.current) return;
    // Downward only — dragging up shouldn't lift the sheet off its edge.
    sheetRef.current.style.transform = `translateY(${Math.max(0, dy)}px)`;
    sheetRef.current.style.transition = "none";
  }, []);

  const settle = useCallback((dy: number) => {
    const el = sheetRef.current;
    if (!el) return;
    if (dy > DISMISS_PX) {
      el.style.transition = "transform 250ms cubic-bezier(0.32,0.72,0,1)";
      el.style.transform = "translateY(100%)";
      setTimeout(onClose, 240);
      return;
    }
    el.style.transition = "transform 300ms cubic-bezier(0.34,1.56,0.64,1)";
    el.style.transform = "translateY(0)";
  }, [onClose]);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (claimed(e)) return;
    const wasVertical = axis.current === "vertical" && dragging.current;
    axis.current = "pending";
    dragging.current = false;
    if (!wasVertical) return;
    settle(e.changedTouches[0].clientY - startY.current);
  }, [settle]);

  const onTouchCancel = useCallback(() => {
    axis.current = "pending";
    if (!dragging.current) return;
    dragging.current = false;
    settle(0); // spring back — a cancelled gesture is not a dismissal
  }, [settle]);

  return { sheetRef, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel };
}
