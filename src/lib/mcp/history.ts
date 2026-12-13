/**
 * Traveller history for the connector (12 Dec 2026). Every place, restaurant and activity a user has had
 * on a day of a past journey is already stored (cards on days, places with their Google ids). This reads
 * them back for a new trip to the same city: what they did before, so the AI plans something new, and
 * which of the new trip's cards are repeats. A repeat is only added again when the user asks for it
 * (add_places `revisit: true`).
 *
 * A past journey is one that ended before this one starts, isn't archived, and whose destination is
 * within NEAR_KM of this one's. Only cards on a day count (an idea left on the map wasn't done), and only
 * food and activities: hotels, flights and travel are not "things they did".
 */

export const NEAR_KM = 60;

export interface HistTrip { id: string; title: string | null; destination: string | null; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string; archived?: boolean | null }
export interface HistCard { trip_id: string; day_id: string | null; place_id: string | null; status?: string | null; archived?: boolean | null; details?: Record<string, unknown> | null; place?: { title: string | null; type: string | null; sub_type: string | null; google_place_id: string | null } | null }
export interface Visit { place: string; kind: string; place_id: string | null; google_place_id: string | null; trip: string; trip_id: string; date: string | null }

export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The user's earlier journeys to the same place as `to` (a trip, or just a point and a start date). */
export function pastTripsNear(to: { id?: string; destination?: string | null; lat: number | null; lng: number | null; start_date: string }, trips: HistTrip[]): HistTrip[] {
  const same = (t: HistTrip) => {
    if (to.lat != null && to.lng != null && t.destination_lat != null && t.destination_lng != null) return km({ lat: to.lat, lng: to.lng }, { lat: t.destination_lat, lng: t.destination_lng }) <= NEAR_KM;
    return !!to.destination && !!t.destination && to.destination.trim().toLowerCase() === t.destination.trim().toLowerCase();
  };
  return trips.filter((t) => t.id !== to.id && t.archived !== true && t.end_date < to.start_date && same(t)).sort((a, b) => b.start_date.localeCompare(a.start_date));
}

/** What they did on those journeys: one visit per place per journey, newest journey first. */
export function visitsOf(trips: HistTrip[], cards: HistCard[], dayDates: Map<string, string>): Visit[] {
  const order = new Map(trips.map((t, i) => [t.id, i]));
  const seen = new Set<string>();
  const out: Visit[] = [];
  const kept = cards
    .filter((c) => order.has(c.trip_id) && c.day_id && c.archived !== true && c.status !== "cut" && c.status !== "interested" && c.place && (c.place.type === "food" || c.place.type === "activity") && !c.details?.from)
    .sort((a, b) => order.get(a.trip_id)! - order.get(b.trip_id)!);
  for (const c of kept) {
    const key = `${c.trip_id}|${c.place!.google_place_id ?? c.place_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const t = trips[order.get(c.trip_id)!];
    out.push({ place: c.place!.title ?? "A place", kind: `${c.place!.type}/${c.place!.sub_type}`, place_id: c.place_id, google_place_id: c.place!.google_place_id, trip: t.title ?? t.destination ?? "an earlier trip", trip_id: t.id, date: dayDates.get(c.day_id!) ?? null });
  }
  return out;
}

/** The earlier visit to this place, by Google id when it has one (place rows can repeat), else by place row. */
export function visitedBefore(visits: Visit[], p: { place_id: string | null; google_place_id: string | null }): Visit | null {
  return visits.find((v) => (p.google_place_id && v.google_place_id === p.google_place_id) || (p.place_id && v.place_id === p.place_id)) ?? null;
}

/** "Went on New York (2026-07-24)". */
export function visitLine(v: Visit): string {
  return `went on ${v.trip}${v.date ? ` (${v.date})` : ""}`;
}
