// The world map's pins (9 Dec 2026): where you've been, where you're booked, and your wishlist.
// One pin per journey (its destination) and one per wishlist place. Brennan's rulings: no country
// shading, no merging nearby pins into a bubble, a different icon per kind, every pin on its own.
import type { Trip, WishlistDestination } from "@/types/database";
import { isPastJourney } from "@/lib/tripRecency";
import { SAMPLE_TITLE } from "@/lib/sampleTrip/itinerary";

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
}

/** Within this distance of home, a journey is not a pin: the week at the cottage, a day downtown. */
export const HOME_RADIUS_KM = 100;

export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

type TripRow = Pick<Trip, "id" | "title" | "destination" | "destination_lat" | "destination_lng" | "end_date" | "archived">;
type WishRow = Pick<WishlistDestination, "id" | "name" | "lat" | "lng">;

/** A journey's short name for its pin: the destination's first part ("Tamarindo"), else the title. */
export function tripPinName(t: Pick<Trip, "title" | "destination">): string {
  const first = (t.destination ?? "").split(/,|—/)[0].trim();
  return first || t.title;
}

export function worldPins(trips: TripRow[], wishlist: WishRow[], home: { lat: number | null; lng: number | null } | null): WorldPin[] {
  const pins: WorldPin[] = [];
  for (const t of trips) {
    if (t.archived || t.title === SAMPLE_TITLE) continue;
    if (t.destination_lat == null || t.destination_lng == null) continue;
    if (home?.lat != null && home.lng != null && kmBetween(home.lat, home.lng, t.destination_lat, t.destination_lng) < HOME_RADIUS_KM) continue;
    pins.push({ key: `trip:${t.id}`, kind: isPastJourney(t) ? "been" : "booked", name: tripPinName(t), lat: t.destination_lat, lng: t.destination_lng, tripId: t.id });
  }
  for (const w of wishlist) {
    if (w.lat == null || w.lng == null) continue;
    pins.push({ key: `wish:${w.id}`, kind: "wish", name: w.name, lat: w.lat, lng: w.lng, wishId: w.id });
  }
  return pins;
}

export function countByKind(pins: WorldPin[]): Record<PinKind, number> {
  const n: Record<PinKind, number> = { booked: 0, been: 0, wish: 0 };
  for (const p of pins) n[p.kind]++;
  return n;
}
