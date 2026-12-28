/**
 * Create my trip (19 Dec 2026, Brennan: "instead of 'Plan my trip' it should
 * say 'Create my trip' and say it's a first draft"). One button on the empty
 * days makes a first draft of the whole trip: the places already saved, and
 * when they do not fill the free days, Google's best-rated things to do and
 * places to eat near the trip's main base. Google only, no Claude: Brennan
 * chose it for cost ("go with Google only"), and Text Search costs him $0.
 *
 * Pure: how many places to fetch, and which of Google's results to keep. The
 * sheet (components/plan/PlanMyTripSheet, create mode) fetches, saves them as
 * ordinary saved places, then runs the same planner as Plan my trip.
 * Mock: plan-my-trip-home.png, option B, approved 19 Dec 2026.
 */
import type { Card } from "@/types/database";
import { townFromAddress } from "@/lib/stays/brief";
import { NEAR_KM } from "./mealsOnDays";

/** Places a free day takes in a first draft: three with children or seniors (the gentle pace), four otherwise. */
export const PER_DAY = { gentle: 3, normal: 4 } as const;
/** Google returns 20 results a search; one kind of search never gives more. */
export const MAX_PICKS = 20;
/**
 * A long stay needs more than one search can give: 14 nights in Lisbon is about
 * 50 things to do, and with 20 the second week ran thin (20 Dec 2026). After
 * "things to do", these are searched in turn until the free days are covered.
 */
export const MORE_TODO_KINDS = ["museum", "park", "guided"] as const;
/** The most things to do one draft fetches: every kind searched once. */
export const MAX_TODO = MAX_PICKS * (1 + MORE_TODO_KINDS.length);
/** Below this, a Google result is not good enough to put on someone's trip unasked. */
export const MIN_RATING = 4.2;
export const MIN_REVIEWS = 50;
/**
 * How far from the base a pick may be. Google answers "things to do in" a
 * country or region with the whole of it: Rome's cached search, centred on
 * Italy, held Amalfi, Venice, Milan and Pisa (19 Dec 2026).
 */
export const MAX_KM = 30;

/**
 * How many things to do and places to eat to fetch, for the days the saved
 * places leave free. `free` and `used` are in days (halves allowed), as
 * lib/plan/draftRows planRoom gives them.
 */
export function picksNeeded(free: number, used: number, gentle: boolean): { todo: number; food: number } {
  const left = Math.max(0, free - used);
  if (left < 0.5) return { todo: 0, food: 0 };
  const todo = Math.min(MAX_TODO, Math.ceil(left * (gentle ? PER_DAY.gentle : PER_DAY.normal)));
  // One meal out a free day; the planner puts each near that day's places (lib/plan/mealsOnDays).
  const food = Math.min(MAX_PICKS, Math.ceil(left));
  return { todo, food };
}

export interface GoogleResult {
  placeId: string;
  name: string;
  rating: number | null;
  reviews: number | null;
  lat?: number | null;
  lng?: number | null;
}

/**
 * The best of Google's results that are not already on the trip: well rated
 * by enough people, best first (rating, then how many reviewed it), each
 * place once; with `near`, only within MAX_KM of it.
 */
export function pickPlaces<T extends GoogleResult>(results: T[], onTrip: Set<string>, n: number, near?: { lat: number; lng: number }, maxKm: number = MAX_KM): T[] {
  if (n <= 0) return [];
  const seen = new Set<string>();
  return results
    .filter((r) => !!r.placeId && !r.placeId.startsWith("tm:") && !onTrip.has(r.placeId))
    .filter((r) => (r.rating ?? 0) >= MIN_RATING && (r.reviews ?? 0) >= MIN_REVIEWS)
    .filter((r) => !near || (r.lat != null && r.lng != null && kmBetween(near, { lat: r.lat, lng: r.lng }) <= maxKm))
    .filter((r) => (seen.has(r.placeId) ? false : (seen.add(r.placeId), true)))
    .sort((a, b) => score(b) - score(a))
    .slice(0, n);
}

/** A restaurant is picked this close to a day's places, so the planner can put it on that day (./mealsOnDays). */
export const MEAL_KM = NEAR_KM;

export interface MealDay { dayId: string; lat: number; lng: number; label: string }

/**
 * The planned days with no restaurant on them, and where each one is (28 Dec
 * 2026, Brennan). Restaurants were fetched only for the days saved places left
 * free, so a journey whose own places filled every day got none at all: 21
 * beaches and towns on 12 days, not one meal. Now every planned day gets one,
 * near its first place. `rows` is the draft; `cards` the journey with its places.
 */
export function mealDays(rows: { day_id: string; place_id: string }[], cards: Card[], dayIds: string[]): MealDay[] {
  const placeOf = new Map(cards.filter((c) => c.place_id && c.place).map((c) => [c.place_id as string, c.place!]));
  const out: MealDay[] = [];
  for (const dayId of dayIds) {
    const places = [
      ...cards.filter((c) => c.status === "in_itinerary" && c.day_id === dayId).map((c) => c.place),
      ...rows.filter((r) => r.day_id === dayId).map((r) => placeOf.get(r.place_id)),
    ].filter((p): p is NonNullable<typeof p> => !!p);
    if (places.some((p) => p.type === "food" && p.sub_type === "restaurant")) continue;
    const sight = places.find((p) => p.type === "activity" && p.lat != null && p.lng != null);
    if (!sight) continue;
    out.push({ dayId, lat: sight.lat as number, lng: sight.lng as number, label: townFromAddress(sight.address ?? null) ?? sight.title });
  }
  return out.slice(0, MAX_PICKS);
}

function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function score(r: GoogleResult): number {
  return (r.rating ?? 0) * Math.log10((r.reviews ?? 0) + 10);
}

/**
 * The names to search, narrowest first (20 Dec 2026). A suggestion like
 * "Madagascar, Yaoundé, Cameroon" (a neighbourhood) finds nothing on Google;
 * each try drops the leading part, as the cover search does (lib/coverQueries).
 */
export function widerLabels(label: string): string[] {
  const parts = label.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.map((_, i) => parts.slice(i).join(", "));
}

/**
 * Where the first draft is centred (20 Dec 2026). Normally the base. When the
 * destination is bigger than a day's reach (a country, "Madagascar"), Google's
 * results sit far from its middle and none pass MAX_KM; then the draft is
 * centred on the result with the most other results within MAX_KM, the place
 * most of the sights are, instead of planning nothing.
 */
export function draftCentre<T extends GoogleResult>(results: T[], base: { lat: number; lng: number }, want: number): { lat: number; lng: number } {
  const pts = results.filter((r): r is T & { lat: number; lng: number } => r.lat != null && r.lng != null);
  const nearBase = pts.filter((p) => kmBetween(base, p) <= MAX_KM).length;
  if (nearBase >= Math.min(want, 3) || !pts.length) return base;
  let best = pts[0], bestN = -1;
  for (const p of pts) {
    const n = pts.filter((q) => kmBetween(p, q) <= MAX_KM).length;
    if (n > bestN) { best = p; bestN = n; }
  }
  return bestN > nearBase ? { lat: best.lat, lng: best.lng } : base;
}
