// The world map through the Roam connector (9 Dec 2026, Brennan: "update the mcp connector so AI
// apps can see this stuff too"). The same pins the /world page draws (lib/world/pins worldPins):
// journeys booked and been, places he has been with no journey (been_places), and his wishlist.
import { worldPins, kmBetween } from "@/lib/world/pins";

export interface WorldTrip { id: string; title: string; destination: string; destination_lat: number | null; destination_lng: number | null; start_date: string; end_date: string; archived: boolean | null }
export interface WorldWish { id: string; name: string; location: string | null; lat: number | null; lng: number | null; why: string | null }
export interface WorldBeen { id: string; name: string; lat: number; lng: number; year: number | null }

/** get_world_map's answer: every pin, grouped the way the map's Filter groups them. */
export function worldMapOut(trips: WorldTrip[], wish: WorldWish[], been: WorldBeen[], home: { lat: number | null; lng: number | null } | null, mapUrl: string) {
  const pins = worldPins(trips.map((t) => ({ ...t, archived: !!t.archived })), wish, home, been);
  const tripById = new Map(trips.map((t) => [t.id, t]));
  const beenById = new Map(been.map((b) => [b.id, b]));
  const wishById = new Map(wish.map((w) => [w.id, w]));
  const km = (lat: number, lng: number) => (home?.lat != null && home.lng != null ? Math.round(kmBetween(home.lat, home.lng, lat, lng)) : undefined);
  const booked = pins.filter((p) => p.kind === "booked").map((p) => {
    const t = tripById.get(p.tripId!)!;
    return { trip_id: t.id, name: p.name, title: t.title, start_date: t.start_date, end_date: t.end_date, km_from_home: km(p.lat, p.lng) };
  });
  const beenOut = pins.filter((p) => p.kind === "been").map((p) => {
    if (p.tripId) { const t = tripById.get(p.tripId)!; return { kind: "journey" as const, trip_id: t.id, name: p.name, year: Number(t.end_date.slice(0, 4)) || null, km_from_home: km(p.lat, p.lng) }; }
    const b = beenById.get(p.beenId!)!;
    return { kind: "place" as const, been_id: b.id, name: b.name, year: b.year, km_from_home: km(p.lat, p.lng) };
  });
  const wishOut = pins.filter((p) => p.kind === "wish").map((p) => {
    const w = wishById.get(p.wishId!)!;
    return { wishlist_id: w.id, name: w.name, location: w.location, why: w.why, kind: p.sub ?? null };
  });
  return {
    map_url: mapUrl,
    counts: { booked: booked.length, been: beenOut.length, wishlist: wishOut.length },
    booked, been: beenOut, wishlist: wishOut,
    note: "Journeys within 100 km of home are not on the map; a past place within 50 km of a journey is that journey's pin.",
  };
}

/** A wishlist entry already there: the same Google place, or within about 5 km (the app's own check). */
export function sameWish(wish: (Pick<WorldWish, "id" | "lat" | "lng"> & { place_id?: string | null })[], placeId: string, lat: number, lng: number) {
  return wish.find((w) => w.place_id === placeId || (w.lat != null && w.lng != null && Math.abs(w.lat - lat) < 0.05 && Math.abs(w.lng - lng) < 0.05)) ?? null;
}

/** A year he could have been somewhere: 1900 up to this year. */
export function validYear(y: unknown, now = new Date()): number | null {
  return typeof y === "number" && Number.isInteger(y) && y >= 1900 && y <= now.getFullYear() ? y : null;
}
