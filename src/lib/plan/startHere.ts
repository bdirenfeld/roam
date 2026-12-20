/**
 * A new journey's two ways to start (1 Oct 2026, the how-to storyboards:
 * uploading a booking was three steps deep and a new journey had no "start
 * here"). Mock: start-here.png, approved with two changes — each button goes
 * on its own (a booking uploaded must not take "Find places" with it), and the
 * upload names cars too.
 *
 * Upload a booking: until a hotel, flight or rental car is on a day, and on
 * the phone's day only on the journey's first day (Brennan, 2 Oct 2026: "it
 * makes sense to have it on the first day if you haven't uploaded anything,
 * but I don't want it on the other ones"). The week shows one over the whole
 * week, so it passes nothing.
 * Find places: until something to do or eat is on the journey, saved or planned.
 *
 * Plan my trip (10 Oct 2026, growth audit): once something is saved and nothing
 * is planned yet — the moment Plan my trip has material. It plans from the
 * journey's SAVED places (lib/plan/draftTrip), so on an empty journey it would
 * only say "Nothing saved to plan yet"; Find places comes first. Shown on every
 * phone day, since it plans the whole journey.
 *
 * And once a stop is planned — something to do or eat on a day, not just
 * saved — the whole card goes, both buttons and its video row (Brennan, 2 Oct
 * 2026: his Japan journey, 46 stops on its days and its ryokans only saved,
 * still showed "Upload a booking" on day 1, wrong for a journey well past its
 * start). Bookings stays in the menu.
 *
 * Create my trip (19 Dec 2026, Brennan: "Plan My Trip should not be on the map
 * view ... We need to figure out a home for it", then "it should say 'Create my
 * trip' and say it's a first draft"). Its home is the empty days, as the planner
 * counts them (createDays): a whole day with nothing to do on it, not the first
 * or last day (travel days) and not a day off the pace keeps free. The host
 * decides and passes create; saved places or not (it fetches Google's picks
 * when nothing is saved, lib/plan/createTrip). It replaces Find places on the
 * card: Find stays on the map. Mock: plan-my-trip-home.png, option B.
 */

import type { Card, Day } from "@/types/database";
import { daysOfCity, type TripCity } from "@/lib/trip/cities";
import { draftDays } from "./draftRows";
import { paceDays } from "./pace";

export interface StartCard {
  day_id: string | null;
  status?: string | null;
  details?: Record<string, unknown> | null;
  place?: { type?: string | null; sub_type?: string | null } | null;
}

const BOOKED = new Set(["hotel", "flight_arrival", "flight_departure"]);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function isBooking(c: StartCard): boolean {
  if (!c.day_id || c.status === "cut" || c.status === "interested") return false;
  if (BOOKED.has(c.place?.sub_type ?? "")) return true;
  // A rental car's pick-up card (lib/confirmations/toCards) carries its drop-off day.
  return !!str(c.details?.drop_off) || /^(pick up|return) (the )?rental car/i.test(str(c.details?.title));
}

function isPlace(c: StartCard): boolean {
  return c.status !== "cut" && (c.place?.type === "activity" || c.place?.type === "food");
}

/** Something to do or eat placed on a day (not only saved there, not cut). */
function isPlannedStop(c: StartCard): boolean {
  return !!c.day_id && c.status === "in_itinerary" && isPlace(c);
}

/**
 * The days Create my trip could still fill, in order, by the planner's own
 * rules (lib/plan/draftRows draftDays, lib/plan/pace paceDays): a whole free
 * day, so never the travel days at either end, and not the day off that comes
 * after a full run of busy days (paceDays maxRun: five, four with children),
 * counting the days already planned — so once the draft has filled what it
 * will, nothing is left and the row goes, though a rest day is still empty.
 * Without the travellers' ages hosts pass kids false; the sheet checks again with them.
 */
export function createDays(days: Pick<Day, "id" | "date" | "day_number">[], cards: Card[], kids: boolean, openEnd: boolean | TripCity[] | null = false): string[] {
  // A multi-city journey (lib/trip/cities): each city's days by its own rules,
  // so the move day is that city's arrival, as Plan it for me plans it.
  if (Array.isArray(openEnd)) {
    const cities = openEnd;
    return cities.flatMap((_, i) => {
      const cDays = daysOfCity(days, cities, i);
      const ids = new Set(cDays.map((d) => d.id));
      const openEnd = i < cities.length - 1;
      return createDays(cDays, cards.filter((c) => !c.day_id || ids.has(c.day_id)), kids, openEnd);
    });
  }
  openEnd = !!openEnd;
  const scheduled = cards.filter((c) => c.status === "in_itinerary" && c.day_id);
  const paced = paceDays(draftDays(days, scheduled, openEnd), kids, openEnd);
  const open: string[] = [];
  let run = 0;
  for (const d of paced.days) {
    if (scheduled.some((c) => c.day_id === d.id && c.place?.type === "activity")) { run++; continue; }
    if (d.free < 0.75) { run = 0; continue; }
    if (run >= paced.maxRun) { run = 0; continue; }
    open.push(d.id);
    run++;
  }
  return open;
}

export interface StartSteps {
  upload: boolean;
  find: boolean;
  /** Create my trip. */
  plan: boolean;
  /** Nothing planned on any day yet: the card's how-to video belongs to a new journey only. */
  fresh: boolean;
}

/** opts.create: the host's answer to "may Create my trip be offered here" (createDays, and the journey not over). */
export function startSteps(cards: StartCard[], opts: { firstDay?: boolean; create?: boolean } = {}): StartSteps {
  const firstDay = opts.firstDay ?? true;
  const create = !!opts.create;
  if (cards.some(isPlannedStop)) return { upload: false, find: false, plan: create, fresh: false };
  const saved = cards.some(isPlace);
  return { upload: firstDay && !cards.some(isBooking), find: !saved && !create, plan: create, fresh: true };
}
