// "Replan this journey" (20 Dec 2026, Brennan): a row in trip Settings with
// two choices. "Keep my places" redoes what Plan it for me added and nobody
// has touched since; "Start from scratch" clears every planned place and plans
// the whole journey fresh. Nothing is lost either way: the user's own places
// go back to being saved pins (the planner places them again), bookings and
// confirmed cards stay where they are, and Undo puts everything back.
import type { Card } from "@/types/database";
import { planMark, untouchedPlan } from "./draftRows";
import { createTap } from "./createOnce";

export type ReplanMode = "keep" | "scratch";

/** The places a plan is made of. Logistics (flights, stays, travel) and notes are never moved. */
const PLANNABLE = new Set(["activity", "food"]);

export interface ReplanChanges {
  /** Cards Plan it for me made: deleted (the saved pin each came from stays). */
  remove: Card[];
  /** The user's own places on days: back to saved pins, so the fresh plan places them. */
  unschedule: Card[];
}

export function replanChanges(cards: Card[], mode: ReplanMode): ReplanChanges {
  if (mode === "keep") return { remove: cards.filter(untouchedPlan), unschedule: [] };
  const onDay = cards.filter((c) => !!c.day_id && !c.confirmed);
  // Everything Plan it for me put on a day, moved since or not: its pin is still saved.
  const remove = onDay.filter((c) => !!planMark(c));
  const unschedule = onDay.filter((c) => !planMark(c) && PLANNABLE.has(c.place?.type ?? ""));
  return { remove, unschedule };
}

/** Where Replan lands: the same screen and flag as "Plan it for me" (lib/tripHref newJourneyHref). */
export function replanHref(tripId: string, o: { phone: boolean; mode: ReplanMode; tap?: string }): string {
  return `/trips/${tripId}/${o.phone ? "map" : "plan"}?create=${o.tap ?? createTap()}&replan=${o.mode}`;
}

/** The replan choice carried in the address, or null. */
export function replanMode(search: string): ReplanMode | null {
  const v = new URLSearchParams(search).get("replan");
  return v === "keep" || v === "scratch" ? v : null;
}
