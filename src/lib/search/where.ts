/** Where a search happens and is measured from: the bed that night, the middle of a day, and what people call it. */
import type { Card, Day } from "@/types/database";
import type { Spot } from "./ask";
import type { Hit } from "./hits";
import { km } from "@/lib/plan/dayGroups";

/** What people call where they sleep: "the villa", not "Villa Zambaldi" on every row. A name that says neither is kept. */
export function called(stay: string): string {
  const w = stay.match(/\b(villa|hotel|apartment|hostel|resort|cottage|cabin|chalet|farmhouse|agriturismo|ryokan|lodge|inn|house)\b/i)?.[1].toLowerCase();
  return w ? `the ${w === "inn" || w === "lodge" ? "hotel" : w}` : stay;
}

/**
 * What to ask Google for a day trip (23 Dec 2026). Asked as typed it lists tour offices and wedding
 * villas. A region's trip wants its famous sights (Tuscany: Siena, Pisa, Florence); a city's, what is outside it.
 */
export function dayTripText(destination: string | null | undefined, town: string | null | undefined): string {
  const place = (destination ?? "").split(",")[0].trim() || (town ?? "").trim();
  return town && place.toLowerCase() !== town.trim().toLowerCase() ? `famous tourist attractions in ${place}` : `best day trips outside ${place} sights`;
}

/** Somewhere to go, not someone to book with, and far enough to be a trip. What came back when too little is. */
export function worthTheDrive(hits: Hit[], from: { lat: number; lng: number }): Hit[] {
  const out = hits.filter((h) => km(from, h) >= 10 && !/agency|service|venue|operator|lodging|hotel/.test(h.primary ?? ""));
  return out.length >= 3 ? out : hits;
}

const isStay = (c: Card) => c.place?.sub_type === "hotel" || c.place?.sub_type === "accommodation";
const spot = (c: Card): Spot | null => (c.place?.lat != null && c.place?.lng != null ? { title: c.place.title, lat: c.place.lat, lng: c.place.lng } : null);

/** Where they sleep on a date: on a changeover day, the one they arrive at. */
export function stayOn(date: string | null, cards: Card[], days: Day[]): Spot | null {
  const at = (d: Day | undefined) => (d ? cards.filter((c) => c.day_id === d.id && isStay(c) && spot(c)) : []);
  const i = date ? days.findIndex((d) => d.date === date) : -1;
  if (i >= 0) {
    const here = at(days[i]);
    const next = new Set(at(days[i + 1]).map((c) => c.place_id));
    const c = here.find((x) => next.has(x.place_id)) ?? here[here.length - 1];
    if (c) return spot(c);
  }
  return null;
}

/** Where a day happens: where they sleep, else the middle of its stops. */
export function dayCentre(date: string, cards: Card[], days: Day[]): Spot | null {
  const day = days.find((d) => d.date === date);
  if (!day) return null;
  const stops = cards.filter((c) => c.day_id === day.id && !isStay(c) && c.place?.type !== "logistics").map(spot).filter((s): s is Spot => !!s);
  const stay = stayOn(date, cards, days);
  if (stay) return stay;
  if (!stops.length) return null;
  return { title: stops[0].title, lat: stops.reduce((s, p) => s + p.lat, 0) / stops.length, lng: stops.reduce((s, p) => s + p.lng, 0) / stops.length };
}
