/**
 * Multi-city journeys (20 Dec 2026, Brennan: "The trip needs to be the cities
 * that you actually go in"). trips.cities holds them in order; each city starts
 * the day the one before ends: that is the move day, and it belongs to the
 * city you arrive in. One city: cities is null and destination is the city.
 */
import type { TripCity } from "@/types/database";

export type { TripCity };

/** The journey's cities, or null when it has one. */
export function tripCities(trip: { cities?: TripCity[] | null }): TripCity[] | null {
  const c = trip.cities;
  return Array.isArray(c) && c.length > 1 ? c : null;
}

/** Which city a date is in: the move day is the arriving city's. -1 outside the journey. */
export function cityIndexOn(cities: TripCity[], date: string): number {
  for (let i = cities.length - 1; i >= 0; i--) {
    const c = cities[i];
    const last = i === cities.length - 1;
    if (date >= c.start && (last ? date <= c.end : date < cities[i + 1].start)) return i;
  }
  return -1;
}

/** The days in city i, in trip order. */
export function daysOfCity<D extends { date: string }>(days: D[], cities: TripCity[], i: number): D[] {
  return [...days].filter((d) => cityIndexOn(cities, d.date) === i).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Where each day's weather comes from: the city you are in that day (Brennan,
 * 20 Dec 2026: the Florence days showed Rome's forecast). Empty for one city.
 */
export function cityWeatherAnchors(cities: TripCity[] | null): { date: string; lat: number; lng: number }[] {
  if (!cities) return [];
  const out: { date: string; lat: number; lng: number }[] = [];
  const end = cities[cities.length - 1].end;
  for (let t = Date.parse(cities[0].start + "T00:00:00Z"); ; t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    if (date > end) break;
    const i = cityIndexOn(cities, date);
    if (i >= 0) out.push({ date, lat: cities[i].lat, lng: cities[i].lng });
  }
  return out;
}

/** True on a day you move from one city to the next. */
export function isMoveDay(cities: TripCity[], date: string): boolean {
  return cities.some((c, i) => i > 0 && c.start === date);
}

/** The nearest city to a point (a saved place belongs to the city it is in). */
export function nearestCity(cities: TripCity[], p: { lat: number; lng: number }): number {
  let best = 0, bestD = Infinity;
  cities.forEach((c, i) => {
    const d = (c.lat - p.lat) ** 2 + ((c.lng - p.lng) * Math.cos((p.lat * Math.PI) / 180)) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/**
 * The cities as the form holds them, checked: each one starts where the last
 * ended and ends after it starts. Null when that does not hold.
 */
export function checkCities(cities: TripCity[]): TripCity[] | null {
  if (cities.length < 2) return null;
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i];
    if (!c.name || !c.start || !c.end || c.end <= c.start) return null;
    if (i > 0 && c.start !== cities[i - 1].end) return null;
  }
  return cities;
}

/** Nights in a city: its end minus its start. */
export function cityNights(c: Pick<TripCity, "start" | "end">): number {
  return Math.max(0, Math.round((Date.parse(c.end + "T00:00:00Z") - Date.parse(c.start + "T00:00:00Z")) / 86400000));
}

/** The day strip's band colours, one per city in turn. */
export const CITY_COLORS = ["#0D9488", "#B0541F", "#4F46E5", "#CA8A04", "#BE185D", "#15803D"];

/** What the day strip shows under a date: the city's colour, and its name on its first day. */
export function cityBand(cities: TripCity[] | null, date: string): { index: number; color: string; label: string | null } | null {
  if (!cities) return null;
  const i = cityIndexOn(cities, date);
  if (i < 0) return null;
  const first = date === cities[i].start;
  return { index: i, color: CITY_COLORS[i % CITY_COLORS.length], label: first ? cities[i].name.split(",")[0] : null };
}
