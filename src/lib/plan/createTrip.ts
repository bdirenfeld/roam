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

/** Places a free day takes in a first draft: three with children or seniors (the gentle pace), four otherwise. */
export const PER_DAY = { gentle: 3, normal: 4 } as const;
/** Google returns 20 results a search; a draft never asks for more than that. */
export const MAX_PICKS = 20;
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
  const todo = Math.min(MAX_PICKS, Math.ceil(left * (gentle ? PER_DAY.gentle : PER_DAY.normal)));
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
export function pickPlaces<T extends GoogleResult>(results: T[], onTrip: Set<string>, n: number, near?: { lat: number; lng: number }): T[] {
  if (n <= 0) return [];
  const seen = new Set<string>();
  return results
    .filter((r) => !!r.placeId && !r.placeId.startsWith("tm:") && !onTrip.has(r.placeId))
    .filter((r) => (r.rating ?? 0) >= MIN_RATING && (r.reviews ?? 0) >= MIN_REVIEWS)
    .filter((r) => !near || (r.lat != null && r.lng != null && kmBetween(near, { lat: r.lat, lng: r.lng }) <= MAX_KM))
    .filter((r) => (seen.has(r.placeId) ? false : (seen.add(r.placeId), true)))
    .sort((a, b) => score(b) - score(a))
    .slice(0, n);
}

function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

function score(r: GoogleResult): number {
  return (r.rating ?? 0) * Math.log10((r.reviews ?? 0) + 10);
}
