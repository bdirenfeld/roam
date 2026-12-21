import type { Card, Day, DayWithCards } from "@/types/database";

/**
 * A trip's rows as the week draws them (20 Dec 2026, phone-first). The Plan page
 * and the phone's copy both use these, so the two can never show different weeks.
 */

export function weekDays(days: Day[], cards: Card[]): DayWithCards[] {
  return days.map((d) => ({ ...d, cards: cards.filter((c) => c.day_id === d.id && c.status === "in_itinerary") }));
}

// A saved place shown without its day is a copy of its row. The same copy each
// time, and a way back to the row, so nothing takes it for an edit.
const dayless = new WeakMap<Card, Card>();
const source = new WeakMap<Card, Card>();
export const sourceOf = (c: Card): Card => source.get(c) ?? c;

/**
 * The saved places beside the week. A saved place is saved whatever day it
 * carries: 31 of Japan's 48 saved pins hold a stale day_id, and filtering on
 * `day_id is null` left them off the week's map and out of "Plan my trip"
 * (28 Sep 2026). The pile reads them as dayless; the rows are not touched.
 */
export function savedPile(cards: Card[]): Card[] {
  return cards
    .filter((c) => c.status === "interested" && c.place_id && c.place && c.place.lat != null && c.place.lng != null)
    .map((c) => {
      if (!c.day_id) return c;
      let d = dayless.get(c);
      if (!d) { d = { ...c, day_id: null as unknown as string }; dayless.set(c, d); source.set(d, c); }
      return d;
    });
}
