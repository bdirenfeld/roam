/** Where a person lives and their passport, as the admin shows it (24 Dec 2026). All of it is what they put in Profile. */
import { homeCountryName } from "@/lib/budget/currency";
import { placeFrom } from "./address";
import { readHomeCity } from "@/lib/homeCity";

export interface Lives { address: string; city: string; region: string; country: string; passport: string }

/** People type "CA", "canada" or "Canadian": one spelling, or the filter lists it three times. */
export function countryLabel(raw: string | null | undefined): string {
  const known = homeCountryName(raw);
  return known ? known.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/ (And|Of|The) /g, (w) => w.toLowerCase()) : (raw ?? "").trim();
}

export function livesFrom(row: { home_city?: unknown; home_country?: string | null; passport_country?: string | null; home_address?: string | null }): Lives {
  const c = readHomeCity(row.home_city);
  const address = row.home_address?.trim() ?? "";
  // The city they picked; without one, what their address says.
  const from = c ? { city: c.name, region: c.region, country: c.country } : placeFrom(address);
  return { address, city: from.city, region: from.region, country: countryLabel(from.country || row.home_country), passport: countryLabel(row.passport_country) };
}

/** "Toronto, Ontario, Canada", without saying Singapore three times. */
export const livesLine = (l: Lives | undefined): string => (l ? Array.from(new Set([l.city, l.region, l.country].filter(Boolean))).join(", ") : "");

/** Their address where they gave one, or as much as they did give. */
export const addressOf = (l: Lives | undefined): string => l?.address || livesLine(l);

export const ATTRS = ["Country", "Province or state", "City", "Passport"] as const;
export type Attr = (typeof ATTRS)[number];
export type Picks = Partial<Record<Attr, string>>;

export function attrOf(l: Lives | undefined, a: Attr): string {
  if (!l) return "";
  // London, England and London, Ontario are two choices.
  return a === "Country" ? l.country : a === "Province or state" ? l.region : a === "Passport" ? l.passport : l.city && Array.from(new Set([l.city, l.region || l.country].filter(Boolean))).join(", ");
}
export const attrChoices = (all: (Lives | undefined)[], a: Attr): string[] => Array.from(new Set(all.map((l) => attrOf(l, a)).filter(Boolean))).sort((x, y) => x.localeCompare(y));
export const attrsMatch = (l: Lives | undefined, picks: Picks): boolean => ATTRS.every((a) => !picks[a] || attrOf(l, a) === picks[a]);
