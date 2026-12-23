// ── Home city (23 Dec 2026) ───────────────────────────────────────────────
// Kept once, on the person's own row (users.home_city), whichever screen it is
// picked on: Profile, or When to go when it is still empty (Brennan: "two ways
// to put in the home city is better than one"). The province or state gives
// local holidays, the point gives flight distances, and the country fills in
// Home country, which sets their currency.

import { homeCountryName } from "@/lib/budget/currency";
import type { ResolvedPlace } from "@/lib/places/predictions";

export interface HomeCity {
  name: string;
  /** Province or state: "Ontario". Empty where Google gives none. */
  region: string;
  country: string;
  lat: number;
  lng: number;
}

/** The saved value, checked; null for anything else. */
export function readHomeCity(raw: unknown): HomeCity | null {
  const c = raw as Partial<HomeCity> | null;
  if (!c || typeof c !== "object" || typeof c.name !== "string" || !c.name.trim()) return null;
  if (typeof c.lat !== "number" || typeof c.lng !== "number") return null;
  return { name: c.name, region: typeof c.region === "string" ? c.region : "", country: typeof c.country === "string" ? c.country : "", lat: c.lat, lng: c.lng };
}

export function homeCityFrom(place: ResolvedPlace): HomeCity {
  return { name: place.city || place.name, region: place.region ?? "", country: place.country ?? "", lat: place.lat, lng: place.lng };
}

/** "Toronto, Ontario"; the country instead where there is no region, or it repeats the city. */
export function homeCityLabel(c: HomeCity): string {
  const second = c.region && c.region !== c.name ? c.region : c.country;
  return second && second !== c.name ? `${c.name}, ${second}` : c.name;
}

/** What saving a city writes: the city, and the country it is in. */
export function homeCityRow(c: HomeCity): { home_city: HomeCity; home_country?: string } {
  return c.country ? { home_city: c, home_country: c.country } : { home_city: c };
}

/** The region whose holidays apply: only while the city is in the home country they give. */
export function regionFor(city: HomeCity | null, country: string | null | undefined): string | null {
  if (!city?.region) return null;
  if (!country?.trim()) return city.region;
  return homeCountryName(country) === homeCountryName(city.country) ? city.region : null;
}
