/**
 * Which journey a shared place belongs to.
 *
 * Sharing from TikTok saves straight onto a journey's map (Brennan, 26 Sep
 * 2026: "cut out all the middle steps"), so the app has to pick the journey
 * itself. It picks only when the answer is obvious: the place sits within
 * NEARBY_KM of the journey's destination or of any pin already on it. A
 * journey's destination is one point ("Tuscany, Italy" is a spot near Siena)
 * while its pins cover the ground it actually spans — Elba is 150 km from the
 * destination point and next to a dozen Tuscany pins.
 *
 * Nothing close → null, and the person picks from the ranked list.
 */

export interface ShareJourney {
  id: string;
  title: string;
  archived: boolean;
  /** The destination point plus every pinned place, as [lat, lng]. */
  points: [number, number][];
  start_date?: string | null;
  end_date?: string | null;
}

export interface RankedJourney {
  journey: ShareJourney;
  km: number;
}

export const NEARBY_KM = 150;

/** Great-circle distance in km. */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Closest approach of a journey to a place; Infinity when it has no points. */
export function journeyDistanceKm(j: ShareJourney, lat: number, lng: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [pLat, pLng] of j.points) {
    const d = distanceKm(lat, lng, pLat, pLng);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Every journey, nearest first — archived ones after the rest, the way the
 * journeys list already reads. This is the order of the pick list.
 */
export function rankJourneys(journeys: ShareJourney[], lat: number, lng: number): RankedJourney[] {
  return journeys
    .map((journey) => ({ journey, km: journeyDistanceKm(journey, lat, lng) }))
    .sort((a, b) =>
      a.journey.archived === b.journey.archived ? a.km - b.km : a.journey.archived ? 1 : -1,
    );
}

/**
 * The journey to save to without asking, or null. An archived journey counts
 * — Brennan archives journeys he is holding, not ones he has given up (the
 * Santa Barbara anniversary is archived and three weeks away) — but a live
 * journey inside the radius wins over an archived one.
 */
export function nearbyJourney(journeys: ShareJourney[], lat: number, lng: number): ShareJourney | null {
  const close = rankJourneys(journeys, lat, lng).filter((r) => r.km <= NEARBY_KM);
  return close[0]?.journey ?? null;
}

/**
 * The journeys a shared place could go on, closest first (30 Nov 2026, Brennan: "show which trip it's
 * going to — what happens if you have three trips nearby?"). Only those within NEARBY_KM: a far-away
 * trip is almost never where a restaurant belongs, and a new trip covers the rest.
 */
export function nearbyJourneys(journeys: ShareJourney[], lat: number, lng: number): ShareJourney[] {
  return rankJourneys(journeys, lat, lng).filter((r) => r.km <= NEARBY_KM).map((r) => r.journey);
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Apr 1–15, 2028", "Aug 24 – Sep 5, 2027", "Dec 28, 2027 – Jan 3, 2028", so two similar trips tell apart. */
export function datesLabel(start?: string | null, end?: string | null): string {
  if (!start || !end) return "";
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (!sy || !ey) return "";
  if (sy !== ey) return `${MON[sm - 1]} ${sd}, ${sy} – ${MON[em - 1]} ${ed}, ${ey}`;
  if (sm !== em) return `${MON[sm - 1]} ${sd} – ${MON[em - 1]} ${ed}, ${ey}`;
  return sd === ed ? `${MON[sm - 1]} ${sd}, ${sy}` : `${MON[sm - 1]} ${sd}–${ed}, ${sy}`;
}
