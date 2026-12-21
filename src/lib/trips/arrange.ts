import type { Trip } from "@/types/database";
import type { Journeys } from "@/lib/offline/journeys";
import { resolveDefaultDay } from "@/lib/resolveDefaultDay";
import { tripHref } from "@/lib/tripHref";
import { belongsInPastJourneys, isPastJourney } from "@/lib/tripRecency";

export interface Arranged {
  upcoming: Trip[];
  past: Trip[];
  archived: Trip[];
  /** Where each journey opens, in one step (lib/tripHref). */
  hrefs: Record<string, string>;
  /** On a phone, the day each one opens on: today's, clamped to the journey. */
  openDays: Record<string, string>;
}

/** The Journeys page's sections and links. Reads the clock, so the first drawing uses the server's answer. */
export function arrange({ trips, days, userId }: Pick<Journeys, "trips" | "days" | "userId">, phone: boolean): Arranged {
  const byTrip: Record<string, { id: string; date: string }[]> = {};
  for (const d of days) (byTrip[d.trip_id] ??= []).push({ id: d.id, date: d.date });
  const openDays: Record<string, string> = {};
  if (phone) for (const id of Object.keys(byTrip)) {
    const d = resolveDefaultDay(byTrip[id]);
    if (d) openDays[id] = d.id;
  }
  const hrefs: Record<string, string> = {};
  for (const t of trips) hrefs[t.id] = tripHref(t.id, { phone, owner: t.user_id === userId, openDayId: openDays[t.id] });
  // Dates are facts, archive is a choice — never mixed (Brennan, Aug 26):
  // "Past journeys" holds only trips whose dates have passed; explicitly
  // archived trips get their own section whatever their dates. `status`
  // plays no part. (When the past list spans years, add year dividers here.)
  return {
    upcoming: trips.filter((t) => !belongsInPastJourneys(t)),
    past: trips.filter((t) => !t.archived && isPastJourney(t)),
    archived: trips.filter((t) => t.archived === true),
    hrefs,
    openDays,
  };
}
