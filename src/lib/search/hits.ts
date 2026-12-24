/**
 * What the map's search asks Google for, and what it keeps (23 Dec 2026).
 * One Text Search call (Places API, New) brings the facts that answer a
 * question: outdoor tables, a kids' menu, opening hours. The old search bar
 * knew only names, and Find only ratings.
 */
import type { CardType } from "@/types/database";
import { inferType, inferTypeOrSight } from "@/lib/places/inferType";

export const FACTS = [
  "outdoorSeating", "menuForChildren", "goodForChildren", "servesVegetarianFood", "allowsDogs", "takeout",
  "delivery", "reservable", "liveMusic", "goodForGroups", "servesCocktails", "servesBreakfast", "servesBrunch", "restroom",
] as const;
export type Fact = (typeof FACTS)[number] | "wheelchair" | "parking" | "cheap";

export interface Moment { day: number; hour: number; minute: number }
export interface Period { open: Moment; close?: Moment }

export interface Hit {
  placeId: string;
  name: string;
  /** "Italian restaurant", Google's own words. */
  kind: string | null;
  primary: string | null;
  types: string[];
  lat: number;
  lng: number;
  address: string;
  rating: number | null;
  reviews: number | null;
  /** 1 to 4, Google's $ to $$$$. Null when it has none, or it is free. */
  price?: number | null;
  blurb: string | null;
  /** Monday first: "Monday: 12:00 – 3:00 PM". Null when Google has none. */
  hours: string[] | null;
  periods: Period[] | null;
  website: string | null;
  maps: string | null;
  /** Only what Google is sure of: a missing fact is unknown, not no. */
  facts: Partial<Record<Fact, boolean>>;
  /** Kept on the server; never sent to the phone. */
  photoRefs?: string[];
  /** Find's half: why travellers send people here, and where it says so. */
  why?: string;
  source?: { name: string; url: string } | null;
  /** An event's own name, shown over its venue. */
  title?: string | null;
}

export const FIELD_MASK = [
  "id", "displayName", "primaryType", "primaryTypeDisplayName", "types", "location", "formattedAddress", "rating", "userRatingCount",
  "editorialSummary", "regularOpeningHours", "websiteUri", "googleMapsUri", "photos", "businessStatus", "priceLevel",
  "accessibilityOptions", "parkingOptions", ...FACTS,
].map((f) => `places.${f}`).join(",");

export interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  primaryType?: string;
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  location?: { latitude?: number; longitude?: number };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
  editorialSummary?: { text?: string };
  regularOpeningHours?: { periods?: { open?: Partial<Moment>; close?: Partial<Moment> }[]; weekdayDescriptions?: string[] };
  websiteUri?: string;
  googleMapsUri?: string;
  photos?: { name?: string }[];
  businessStatus?: string;
  priceLevel?: string;
  accessibilityOptions?: Record<string, boolean>;
  parkingOptions?: Record<string, boolean>;
  [fact: string]: unknown;
}

const PRICE: Record<string, number> = { PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2, PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4 };
const moment = (m: Partial<Moment>): Moment => ({ day: m.day ?? 0, hour: m.hour ?? 0, minute: m.minute ?? 0 });

/** One Google place as Roam keeps it, or null when it is shut for good or has no spot on the map. */
export function toHit(p: GooglePlace): Hit | null {
  const lat = p.location?.latitude, lng = p.location?.longitude, name = p.displayName?.text;
  if (!p.id || !name || typeof lat !== "number" || typeof lng !== "number") return null;
  if (p.businessStatus && p.businessStatus !== "OPERATIONAL") return null;
  const facts: Hit["facts"] = {};
  for (const f of FACTS) if (typeof p[f] === "boolean") facts[f] = p[f] as boolean;
  const wheel = p.accessibilityOptions?.wheelchairAccessibleEntrance;
  if (typeof wheel === "boolean") facts.wheelchair = wheel;
  const park = Object.values(p.parkingOptions ?? {});
  if (park.length) facts.parking = park.some(Boolean);
  if (p.priceLevel) facts.cheap = p.priceLevel === "PRICE_LEVEL_INEXPENSIVE" || p.priceLevel === "PRICE_LEVEL_FREE";
  const periods = p.regularOpeningHours?.periods;
  return {
    placeId: p.id, name, kind: p.primaryTypeDisplayName?.text ?? null, primary: p.primaryType ?? null, types: p.types ?? [],
    lat, lng, address: p.formattedAddress ?? "", rating: p.rating ?? null, reviews: p.userRatingCount ?? null,
    price: PRICE[p.priceLevel ?? ""] ?? null,
    blurb: p.editorialSummary?.text ?? null,
    hours: p.regularOpeningHours?.weekdayDescriptions?.length ? p.regularOpeningHours.weekdayDescriptions : null,
    periods: periods?.length ? periods.filter((x) => x.open).map((x) => ({ open: moment(x.open!), ...(x.close ? { close: moment(x.close) } : {}) })) : null,
    website: p.websiteUri ?? null, maps: p.googleMapsUri ?? null, facts,
    // "places/<id>/photos/<ref>": the photo store takes the last part.
    photoRefs: (p.photos ?? []).slice(0, 3).map((x) => x.name?.split("/photos/")[1]).filter((x): x is string => !!x),
  };
}

/** Roam's own kind for a place, from its main type first: Google's newer names include "italian_restaurant" and "playground". */
export function kindOf(h: { primary?: string | null; types?: string[]; name: string; title?: string | null }): { type: CardType; sub_type: string } {
  // Something with a name of its own at a venue is an event, whatever the venue is.
  if (h.title) return { type: "activity", sub_type: "event" };
  const p = h.primary ?? "";
  if (/restaurant$|^(pizzeria|steak_house|diner|bistro|food_court)$/.test(p)) return { type: "food", sub_type: "restaurant" };
  if (/^(ice_cream_shop|dessert_shop|dessert_restaurant|candy_store|chocolate_shop|confectionery)$/.test(p)) return { type: "food", sub_type: "dessert" };
  if (/^(coffee_shop|cafe|tea_house)$/.test(p)) return { type: "food", sub_type: "coffee" };
  if (/^(bar|pub|wine_bar|cocktail_bar|night_club)$/.test(p)) return { type: "food", sub_type: "bar" };
  if (/^(playground|park|national_park|state_park|garden|botanical_garden|picnic_ground|city_park|dog_park)$/.test(p)) return { type: "activity", sub_type: "park" };
  if (/^(grocery_store|supermarket|convenience_store|discount_supermarket|hypermarket)$/.test(p)) return { type: "logistics", sub_type: "grocery" };
  if (p === "beach") return { type: "activity", sub_type: "beach" };
  if (/(^|_)museum$/.test(p)) return { type: "activity", sub_type: "museum" };
  if (/^(farmers_market|market)$/.test(p)) return { type: "food", sub_type: "market" };
  const own = p ? inferType([p]) : null;
  if (own?.type && own.sub_type) return { type: own.type, sub_type: own.sub_type };
  return inferTypeOrSight(h.types, h.name);
}
