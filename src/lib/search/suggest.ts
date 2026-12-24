/**
 * The empty search box's list (23 Dec 2026): questions this trip leaves open,
 * not the same six for everyone. A day with no dinner, the first sight's
 * nearest coffee, the shop by the villa, rain with children along.
 */
import type { Card, Day, Trip } from "@/types/database";
import { findBases, type FindBase } from "@/lib/find/gaps";
import { hasChildren } from "@/lib/plan/draftRows";
import { dayChip } from "@/lib/dayChip";
import type { Spot } from "./ask";

export interface Suggestion {
  label: string;
  /** Google's words. Absent for one that Find's own picks answer. */
  text?: string;
  /** Answered by Find: travellers' picks, or the area's yearly events. */
  find?: "self_directed" | "event";
  at: Spot;
  /** Distances are from here, when it is one of their places. */
  from?: string;
  date?: string;
  hour?: number;
}

/** What people call where they sleep: "the villa", not "Villa Zambaldi" on every row. A name that says neither is kept. */
export function called(stay: string): string {
  const w = stay.match(/\b(villa|hotel|apartment|hostel|resort|cottage|cabin|chalet|farmhouse|agriturismo|ryokan|lodge|inn|house)\b/i)?.[1].toLowerCase();
  return w ? `the ${w === "inn" || w === "lodge" ? "hotel" : w}` : stay;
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

export function suggestions(trip: Trip, days: Day[], cards: Card[], today: string, activeDate: string | null = null): Suggestion[] {
  const base: FindBase | undefined = findBases(cards, trip)[0];
  const kids = hasChildren(trip.party_ages, [], trip.party_size ?? 0, trip.start_date);
  const ahead = days.filter((d) => d.date && d.date >= today);
  const pool = ahead.length ? ahead : days;
  const onDay = (d: Day) => cards.filter((c) => c.day_id === d.id);
  const out: Suggestion[] = [];
  const focus = activeDate ? days.find((d) => d.date === activeDate) : pool.find((d) => d.date === today);

  // The first day still without a dinner, or the day on screen.
  const noDinner = (d: Day) => !onDay(d).some((c) => c.place?.type === "food" && (c.start_time ?? "") >= "17:00");
  const last = days[days.length - 1];
  const dinnerDay = focus && noDinner(focus) ? focus : pool.find((d) => noDinner(d) && d !== last && dayCentre(d.date, cards, days)) ?? null;
  const dinnerAt = dinnerDay ? dayCentre(dinnerDay.date, cards, days) : null;
  if (dinnerDay && dinnerAt) out.push({
    label: dinnerDay.date === today ? "Dinner tonight" : `Dinner on ${dayChip(dinnerDay.date, true)}`,
    text: "restaurant for dinner", at: dinnerAt, from: dinnerAt.title, date: dinnerDay.date, hour: 19.5,
  });

  // Something sweet, or coffee, by a sight already on a day.
  const near = [...(focus ? [focus] : []), ...pool].flatMap(onDay).find((c) => c.place?.type === "activity" && spot(c));
  const sight = near ? spot(near) : null;
  if (sight && near) out.push({ label: `${kids ? "Ice cream" : "Coffee"} near ${sight.title}`, text: kids ? "gelato ice cream" : "coffee shop", at: sight, from: sight.title, date: days.find((d) => d.id === near.day_id)?.date });

  if (!base) return out;
  const stay = stayOn(focus?.date ?? null, cards, days) ?? (base.stayName ? { title: base.stayName, lat: base.lat, lng: base.lng } : null);
  const middle: Spot = stay ?? { title: base.label, lat: base.lat, lng: base.lng };
  const around = stay ? `near ${called(stay.title)}` : `in ${base.label}`;
  const from = middle.title;
  out.push({ label: `Things to do in ${base.label}`, find: "self_directed", at: { title: base.label, lat: base.lat, lng: base.lng }, from });
  // Five at most (his yes, 23 Dec 2026): seven was a list to read, not a hint. Anything else is typed.
  if (kids) out.push({ label: "Rainy day with kids", text: "indoor activities and museums for kids", at: middle, from });
  else out.push({ label: `Supermarket ${around}`, text: "supermarket", at: middle, from });
  out.push({ label: "Events on your dates", find: "event", at: { title: base.label, lat: base.lat, lng: base.lng }, from });
  return out;
}
