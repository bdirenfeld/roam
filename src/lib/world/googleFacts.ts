// What Google says about a place, read from the details Roam stored when it was saved
// (places.details is Google's Place Details result). The world map's pin card shows these
// (9 Dec 2026): Google's own kind of place, its one-line description, and the review count.

/** Most specific first: a castle that is also a tourist attraction reads "Museum", not "Sight". */
const LABELS: [string, string][] = [
  ["lodging", "Hotel"],
  ["museum", "Museum"],
  ["art_gallery", "Gallery"],
  ["amusement_park", "Theme park"],
  ["zoo", "Zoo"],
  ["aquarium", "Aquarium"],
  ["campground", "Campground"],
  ["park", "Park"],
  ["natural_feature", "Nature"],
  ["church", "Church"],
  ["hindu_temple", "Temple"],
  ["place_of_worship", "Place of worship"],
  ["restaurant", "Restaurant"],
  ["cafe", "Café"],
  ["bar", "Bar"],
  ["bakery", "Bakery"],
  ["stadium", "Stadium"],
  ["shopping_mall", "Shopping"],
  ["airport", "Airport"],
  ["locality", "City"],
  ["postal_town", "Town"],
  ["sublocality", "Neighbourhood"],
  ["neighborhood", "Neighbourhood"],
  ["colloquial_area", "Area"],
  ["administrative_area_level_2", "Region"],
  ["administrative_area_level_1", "Region"],
  ["country", "Country"],
  ["tourist_attraction", "Sight"],
];

type Details = Record<string, unknown> | null | undefined;

export function googleTypeLabel(details: Details): string | null {
  const types = Array.isArray(details?.types) ? (details!.types as unknown[]).filter((t): t is string => typeof t === "string") : [];
  for (const [t, label] of LABELS) if (types.includes(t)) return label;
  return null;
}

/** The world map legend's kinds of wishlist place, in the order the legend lists them. */
export const WISH_KINDS = ["Cities", "Regions", "Countries", "Nature", "Sights", "Hotels", "Food", "Other"] as const;
export type WishKind = (typeof WISH_KINDS)[number];

const KIND_OF: Record<string, WishKind> = {
  City: "Cities", Town: "Cities", Neighbourhood: "Cities", Area: "Cities",
  Region: "Regions", Country: "Countries",
  Nature: "Nature", Park: "Nature", Campground: "Nature",
  Hotel: "Hotels",
  Restaurant: "Food", "Café": "Food", Bar: "Food", Bakery: "Food",
};

/** Which legend kind a wishlist place falls under; a place Google never matched is "Other". */
export function wishKind(details: Details): WishKind {
  const label = googleTypeLabel(details);
  if (!label) return "Other";
  return KIND_OF[label] ?? "Sights";
}

export function googleSummary(details: Details): string | null {
  const s = details?.editorial_summary as { overview?: unknown } | undefined;
  return typeof s?.overview === "string" && s.overview.trim() ? s.overview.trim() : null;
}

export function googleReviewCount(details: Details): number | null {
  const n = details?.user_ratings_total;
  return typeof n === "number" && n > 0 ? n : null;
}

/** "(115k)", "(4.3k)", "(812)": the count beside the star. */
export function reviewCountLabel(n: number): string {
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(Math.round(n / 100) / 10).toString()}k`;
  return String(n);
}
