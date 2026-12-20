/**
 * The pin drop (20 Dec 2026). Brennan: "we need to ship the animations of the
 * pin dropping. That should have been done for the desktop too." When Plan it
 * for me lands its cards, each new card's pin flies from where it sits on the
 * map, arcs up, and turns into the card in its day slot (the 18 Dec mock: the
 * flying pin morphs into the card and swaps in the same frame, so nothing looks
 * doubled). With no map on screen it drops from above its slot.
 *
 * One effect for every screen: components/fx/PinDropFx (in the app layout)
 * plays it for any element marked data-card-id, on the phone and the computer.
 * Maps register where they draw a place (setMapProjector) so a pin starts on
 * its own spot. This file is the pure part.
 */

export interface PinDropItem { id: string; lat: number | null; lng: number | null; color: string }
export interface Pt { x: number; y: number }
export interface Box { left: number; top: number; width: number; height: number }

export const PIN_DROP_EVENT = "roam:pins-drop";
/** One pin's flight. */
export const FLIGHT_MS = 760;
/** How long the effect waits for a card's slot to appear (the phone opens the day after saving). */
export const WAIT_FOR_SLOT_MS = 3500;
/** A breath between the last pin landing and the ending (20 Dec 2026, Brennan: "a bit more of a delay"). */
export const END_PAUSE_MS = 1400;
/** Resolves after the pause, so the plan is seen on its days before the ending covers it. */
export function pauseBeforeEnd(ms = END_PAUSE_MS): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
/** The whole drop never holds the ending back longer than this. */
export const MAX_TOTAL_MS = 4500;

/** The gap between pins: a few pins one by one, many pins quicker, the whole drop about 1.2 s. */
export function staggerMs(n: number, spread = 1200): number {
  if (n <= 1) return 0;
  return Math.max(spread >= 1200 ? 40 : 20, Math.min(140, Math.round(spread / n)));
}

/** Where a pin starts: its spot on the map when that is on screen, else just above its slot. */
export function startPoint(projected: Pt | null, slot: Box, viewport: { width: number; height: number }): Pt {
  if (projected && projected.x >= 0 && projected.y >= 0 && projected.x <= viewport.width && projected.y <= viewport.height) return projected;
  return { x: slot.left + slot.width / 2, y: Math.max(-20, slot.top - 160) };
}

/**
 * The flight, as Web Animations keyframes on a fixed-position element: a round
 * pin in the card's colour, up an arc, and into the card's exact box.
 */
export function dropKeyframes(from: Pt, slot: Box, color: string, slotRadius: string, slotBackground: string): Keyframe[] {
  const midX = (from.x + slot.left + slot.width / 2) / 2;
  const peak = Math.min(from.y, slot.top) - 90;
  return [
    { left: `${from.x - 7}px`, top: `${from.y - 7}px`, width: "14px", height: "14px", borderRadius: "50%", background: color, opacity: 1, boxShadow: "0 2px 6px rgba(0,0,0,.3)" },
    { offset: 0.45, left: `${midX - 10}px`, top: `${peak}px`, width: "20px", height: "20px", borderRadius: "50%", background: color, opacity: 1, boxShadow: "0 10px 24px rgba(0,0,0,.25)" },
    { offset: 0.8, borderRadius: "10px", background: color, opacity: 1 },
    { left: `${slot.left}px`, top: `${slot.top}px`, width: `${slot.width}px`, height: `${slot.height}px`, borderRadius: slotRadius, background: slotBackground, opacity: 1, boxShadow: "0 0 0 rgba(0,0,0,0)" },
  ];
}

type Projector = (lng: number, lat: number) => Pt | null;
let projector: { owner: unknown; fn: Projector } | null = null;

/** A map says where on screen it draws a place. The last map shown wins; its unmount clears it. */
export function setMapProjector(owner: unknown, fn: Projector): void { projector = { owner, fn }; }
export function clearMapProjector(owner: unknown): void { if (projector?.owner === owner) projector = null; }
export function projectOnMap(lat: number | null, lng: number | null): Pt | null {
  if (lat == null || lng == null || !projector) return null;
  try { return projector.fn(lng, lat); } catch { return null; }
}

/** A Mapbox map as a projector: container-relative points made screen points. */
export function mapboxProjector(map: { project: (ll: [number, number]) => { x: number; y: number }; getContainer: () => HTMLElement }): Projector {
  return (lng, lat) => {
    const r = map.getContainer().getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const p = map.project([lng, lat]);
    if (p.x < 0 || p.y < 0 || p.x > r.width || p.y > r.height) return null;
    return { x: r.left + p.x, y: r.top + p.y };
  };
}

let players = 0;
/** PinDropFx says it is on screen; without it, dropPins resolves at once instead of holding the ending. */
export function pinDropPlayer(on: boolean): void { players += on ? 1 : -1; }

/** How fast one drop plays: the phone's day walk (lib/fx/dayWalk) plays each day quicker. */
export interface DropPace { flightMs?: number; spreadMs?: number }

/** Plays the drop (components/fx/PinDropFx) and resolves when it is done, or after MAX_TOTAL_MS. */
export function dropPins(items: PinDropItem[], pace: DropPace = {}): Promise<void> {
  if (typeof window === "undefined" || !items.length || players <= 0) return Promise.resolve();
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    window.setTimeout(finish, MAX_TOTAL_MS);
    window.dispatchEvent(new CustomEvent(PIN_DROP_EVENT, { detail: { items, done: finish, pace } }));
  });
}
