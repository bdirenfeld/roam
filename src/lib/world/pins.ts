// The world map's pins (9 Dec 2026): where you've been, where you're booked, and your wishlist.
// One pin per journey (its destination) and one per wishlist place. Brennan's rulings: no country
// shading, no merging nearby pins into a bubble, a different icon per kind, every pin on its own.
import type { BeenPlace, Trip, WishlistDestination } from "@/types/database";
import { isPastJourney } from "@/lib/tripRecency";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";
import { WISH_KINDS, wishKind } from "./googleFacts";

export type PinKind = "booked" | "been" | "wish";

export interface WorldPin {
  /** `trip:<id>` or `wish:<id>`; the map's feature id and the card's key. */
  key: string;
  kind: PinKind;
  name: string;
  lat: number;
  lng: number;
  tripId?: string;
  wishId?: string;
  beenId?: string;
  /** The Filter's second level: a wishlist place's kind (Cities, Nature, …); Journeys or Places for Been. */
  sub?: string;
  /** No journey behind it: drawn hollow, the trip map's rule (hollow = an idea, filled = planned). */
  hollow?: boolean;
}

/** The Filter's sub-pills for Been, in order. */
export const BEEN_SUBS = ["Journeys", "Places"] as const;

/** Within this distance of home, a journey is not a pin: the week at the cottage, a day downtown. */
export const HOME_RADIUS_KM = 100;

/** A past place this close to a journey's pin is that journey: one pin, the journey's. */
export const SAME_PLACE_KM = 50;

export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

type TripRow = Pick<Trip, "id" | "title" | "destination" | "destination_lat" | "destination_lng" | "end_date" | "archived">;
type WishRow = Pick<WishlistDestination, "id" | "name" | "lat" | "lng"> & { place?: object | null };

/** A journey's short name for its pin: the destination's first part ("Tamarindo"), else the title. */
export function tripPinName(t: Pick<Trip, "title" | "destination">): string {
  const first = (t.destination ?? "").split(/,|—/)[0].trim();
  return first || t.title;
}

type BeenRow = Pick<BeenPlace, "id" | "name" | "lat" | "lng">;

export function worldPins(trips: TripRow[], wishlist: WishRow[], home: { lat: number | null; lng: number | null } | null, been: BeenRow[] = []): WorldPin[] {
  const pins: WorldPin[] = [];
  const nearHome = (lat: number, lng: number) => home?.lat != null && home.lng != null && kmBetween(home.lat, home.lng, lat, lng) < HOME_RADIUS_KM;
  for (const t of trips) {
    if (t.archived || t.title === SAMPLE_TITLE) continue;
    if (t.destination_lat == null || t.destination_lng == null) continue;
    if (nearHome(t.destination_lat, t.destination_lng)) continue;
    pins.push({ key: `trip:${t.id}`, kind: isPastJourney(t) ? "been" : "booked", name: tripPinName(t), lat: t.destination_lat, lng: t.destination_lng, tripId: t.id, ...(isPastJourney(t) ? { sub: "Journeys" } : {}) });
  }
  // Places he has been with no journey (photo folders, email labels): a "been" pin, unless a journey is there.
  const tripPins = pins.slice();
  for (const b of been) {
    if (nearHome(b.lat, b.lng)) continue;
    if (tripPins.some((p) => kmBetween(p.lat, p.lng, b.lat, b.lng) < SAME_PLACE_KM)) continue;
    pins.push({ key: `been:${b.id}`, kind: "been", name: b.name, lat: b.lat, lng: b.lng, beenId: b.id, sub: "Places", hollow: true });
  }
  for (const w of wishlist) {
    if (w.lat == null || w.lng == null) continue;
    pins.push({ key: `wish:${w.id}`, kind: "wish", name: w.name, lat: w.lat, lng: w.lng, wishId: w.id, sub: wishKind((w.place as { details?: Record<string, unknown> } | null | undefined)?.details) });
  }
  return pins;
}

/** The pins as the map draws them. Booked ones carry their name, and so does the one tapped. */
export function pinFeatures(pins: WorldPin[], selected: string | null = null): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: pins.map((p) => ({
      type: "Feature",
      properties: { key: p.key, kind: p.kind, icon: `pin-${p.kind}${p.hollow ? "-hollow" : ""}`, label: p.kind === "booked" || p.key === selected ? p.name : "" },
      geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    })),
  };
}

/** A kind's sub-pills that have pins, in order, with their counts (the trip map's sub-type row). */
export function subCounts(pins: WorldPin[], kind: PinKind): { sub: string; n: number }[] {
  const order: readonly string[] = kind === "wish" ? WISH_KINDS : kind === "been" ? BEEN_SUBS : [];
  return order.map((sub) => ({ sub, n: pins.filter((p) => p.kind === kind && p.sub === sub).length })).filter((r) => r.n > 0);
}

/** The pins the Filter leaves on the map: the chosen kinds; with one kind chosen, its chosen sub-pills (null = all). */
export function shownPins(pins: WorldPin[], kinds: Set<PinKind>, subs: Set<string> | null): WorldPin[] {
  const only = kinds.size === 1 ? Array.from(kinds)[0] : null;
  return pins.filter((p) => kinds.has(p.kind) && (!subs || p.kind !== only || subs.has(p.sub ?? "")));
}

export function countByKind(pins: WorldPin[]): Record<PinKind, number> {
  const n: Record<PinKind, number> = { booked: 0, been: 0, wish: 0 };
  for (const p of pins) n[p.kind]++;
  return n;
}
