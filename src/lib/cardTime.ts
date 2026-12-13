/**
 * What cardTimes actually reads. `Card` satisfies it, and so does the
 * narrower projection the guest itinerary selects — which is the point: the
 * two readers of a day share this without either pretending to be the other.
 */
import { airportCode, flightLength } from "@/lib/flights/airportZones";

/** Any ordinary day: which day a flight lands on depends on the clocks, not the date (DST moves it an hour at most). */
const REF_DATE = "2027-03-01";
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export type TimedCard = {
  start_time: string | null;
  end_time: string | null;
  details: unknown;
  place?: { sub_type: string | null } | null;
};

/**
 * The clock times a card actually happens at.
 *
 * For everything except a flight this is just what is stored. A flight that
 * takes you somewhere is the exception: it is stored as when you left, and
 * what you want to see is when you land — "7:45 PM" on Rome day 1 put an
 * overnight flight at the bottom of the arrival day.
 *
 * Not every flight is stored that way, which is why this checks rather than
 * assumes. Australia and Costa Rica store the LANDING in start_time and the
 * hotel arrival in end_time, and already read correctly. The departure-first
 * cards are the ones carrying a `departure_time` detail equal to start_time —
 * that equality is the whole test, and it is deliberately strict: a 24-hour
 * "19:45" counts, a 12-hour "4:00" does not, because "4:00" on the New York
 * flight home means 4 PM and matching it loosely would move a departure that
 * is already right.
 */
export function cardTimes(card: TimedCard): { start: string | null; end: string | null } {
  const stored = { start: card.start_time, end: card.end_time };
  if (card.place?.sub_type !== "flight_arrival") return stored;
  if (!card.start_time || !card.end_time) return stored;

  const det = card.details as Record<string, unknown> | null;
  const departure = typeof det?.departure_time === "string" ? det.departure_time : null;
  if (!departure || !/^\d{1,2}:\d{2}$/.test(departure)) return stored;
  if (card.start_time.slice(0, 5) !== departure.padStart(5, "0")) return stored;

  // Saved with its own dates (13 Dec 2026, lib/trips/nights): the card is on the day it leaves.
  // A red-eye landing at 6:30 AM read as landing on its departure day, so the trip's first day
  // showed "6:30 AM Heathrow" and no takeoff.
  if (onDepartureDay(det) && card.end_time.slice(0, 5) < card.start_time.slice(0, 5)) return { start: card.start_time, end: null };

  // Lands on a later day than it leaves, by the airports' own clocks (30 Nov 2026, Japan: 1:00 PM
  // Toronto → 4:35 PM Tokyo the next day): the card is on the day you leave, so it sits at takeoff.
  // Showing the landing time put "4:35 PM Haneda" on the Toronto day.
  const from = typeof det?.origin_airport === "string" ? det.origin_airport : null;
  const to = typeof det?.arriving_at === "string" ? det.arriving_at : null;
  if (from && to && card.end_time.slice(0, 5) > card.start_time.slice(0, 5)) {
    const len = flightLength(airportCode(from), airportCode(to), REF_DATE, toMin(card.start_time), toMin(card.end_time));
    if (len && len.landsOn > REF_DATE) return { start: card.start_time, end: null };
  }
  // The stored end is the landing. Show it alone: a range from a departure to
  // an arrival reads as a four-hour event in the day, which it is not.
  return { start: card.end_time, end: null };
}

/**
 * Where a card sits on a time grid (the week board, the day grid).
 *
 * 5 Dec 2026, Dad's cruise: "Fly to Grantley" 08:15 YYZ → 14:25 BGI sat at
 * 2:45 PM on the desktop week — the landing — so the block read as if you
 * left then. On a grid the block is the takeoff: a same-day flight with both
 * airports sits at start_time. Everything else, and the text that says when
 * you land, keeps cardTimes.
 */
export function gridTimes(card: TimedCard): { start: string | null; end: string | null } {
  const det = card.details as Record<string, unknown> | null;
  if (
    card.place?.sub_type === "flight_arrival" &&
    card.start_time && card.end_time &&
    typeof det?.origin_airport === "string" &&
    typeof det?.arriving_at === "string" &&
    card.end_time.slice(0, 5) > card.start_time.slice(0, 5)
  ) return { start: card.start_time, end: null };
  return cardTimes(card);
}

/**
 * A flight saved with its departure date (the connector's add_flight, 13 Dec 2026) is on the
 * day it leaves, whatever its clock times look like. Before that, a landing earlier than the
 * takeoff was read as a card kept on the day it lands (Rome AC890, entered by hand), and the
 * connector's red-eyes and flights home across the date line read a day early.
 */
export function onDepartureDay(det: Record<string, unknown> | null | undefined): boolean {
  return typeof det?.departure_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(det.departure_date);
}

/**
 * An overnight flight kept on the day it LANDS (19 Nov 2026): the same cards
 * cardTimes moves to their landing, with a landing earlier than the takeoff.
 * Rome AC890 sits on Wed 22 Apr, 19:45 → 10:20: it left Toronto Tue 21 Apr
 * evening and landed Wed morning (the trip starts the 22nd, hotel at noon).
 * The boarding pass and the week's grey band read it from the day before.
 */
export function storedOnLandingDay(card: TimedCard): boolean {
  if (!card.start_time || !card.end_time) return false;
  if (onDepartureDay(card.details as Record<string, unknown> | null)) return false;
  if (card.end_time.slice(0, 5) >= card.start_time.slice(0, 5)) return false;
  return cardTimes(card).start === card.end_time;
}
