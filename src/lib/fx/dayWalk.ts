/**
 * The phone's day walk (20 Dec 2026, Brennan: "I liked how it did that for
 * almost every day. It really showed the trip being populated"). After Plan it
 * for me on a phone, Roam opens each planned day in turn, its pins drop onto
 * it, then it moves on; after the last day, a pause and the ending. The walk is
 * kept in sessionStorage because each day is its own page.
 */
import type { PinDropItem } from "./pinDrop";
import type { PlanEndWords } from "@/lib/planEnd/words";

export const WALK_KEY = "roam:day-walk";
/** A walk older than this is stale (a reload much later never replays it). */
export const WALK_TTL_MS = 2 * 60 * 1000;
/** The whole walk aims to fit in about this, however many days. */
export const WALK_BUDGET_MS = 11000;

export interface WalkStep { dayId: string; items: PinDropItem[] }
export interface DayWalk { tripId: string; steps: WalkStep[]; words: PlanEndWords; at: number }

/** Planned days in trip order, each with the pins that landed on it; days with nothing are left out. */
export function walkSteps(
  days: { id: string; day_number?: number | null; date?: string | null }[],
  created: (PinDropItem & { dayId: string | null })[],
): WalkStep[] {
  const order = [...days].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || (a.day_number ?? 0) - (b.day_number ?? 0));
  const steps: WalkStep[] = [];
  for (const d of order) {
    const items = created.filter((c) => c.dayId === d.id).map(({ id, lat, lng, color }) => ({ id, lat, lng, color }));
    if (items.length) steps.push({ dayId: d.id, items });
  }
  return steps;
}

/** One day's timing: quicker per day on a long trip, never slower than a short one's. */
export function walkTiming(steps: number): { flightMs: number; spreadMs: number; holdMs: number } {
  const per = Math.max(1000, Math.min(2000, Math.round(WALK_BUDGET_MS / Math.max(1, steps))));
  // per ≈ page switch (~250) + spread + flight + hold
  const flightMs = Math.round(per * 0.32);
  const spreadMs = Math.round(per * 0.22);
  const holdMs = Math.round(per * 0.2);
  return { flightMs, spreadMs, holdMs };
}

/** The step for this day, or null when no walk is running here. */
export function stepFor(walk: DayWalk | null, tripId: string, dayId: string, now = Date.now()): number | null {
  if (!walk || walk.tripId !== tripId || now - walk.at > WALK_TTL_MS) return null;
  const i = walk.steps.findIndex((s) => s.dayId === dayId);
  return i < 0 ? null : i;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const store = (): Store | null => (typeof window === "undefined" ? null : window.sessionStorage);

export function saveWalk(walk: DayWalk, s: Store | null = store()): void {
  try { s?.setItem(WALK_KEY, JSON.stringify(walk)); } catch { /* private mode: no walk */ }
}
export function loadWalk(s: Store | null = store()): DayWalk | null {
  try { const raw = s?.getItem(WALK_KEY); return raw ? (JSON.parse(raw) as DayWalk) : null; } catch { return null; }
}
export function clearWalk(s: Store | null = store()): void {
  try { s?.removeItem(WALK_KEY); } catch { /* nothing */ }
}
