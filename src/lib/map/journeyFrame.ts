/**
 * Which cards the journey map pins, and where it opens framed. Shared by the
 * journey map itself and by the day screen, which loads that frame's tiles
 * ahead of time (lib/map/warmJourney, 21 Dec 2026).
 */
import type { Card } from "@/types/database";
import { isTravelLeg, legLines } from "@/lib/travel/leg";
import { legStarts } from "@/lib/map/legLayer";
import { framePins } from "@/lib/map/framePins";

// Skeleton card titles (Day DNA templates) — these never have real locations
const SKELETON_PREFIXES = [
  "morning activity", "afternoon activity", "evening activity",
  "morning coffee", "lunch", "dinner", "aperitivo", "light dinner",
  "check-in", "check-out", "flight to", "flight home",
  "departure", "arrival",
];

export function isSkeletonCard(card: Card): boolean {
  // A skeleton is a placeholder, which by definition never came from Google.
  // Without this guard the title match alone hides genuine places whose names
  // start with a skeleton word — "Lunch Lady", "Dinner Bell", "Arrival Bar".
  if (card.place?.google_place_id) return false;
  const lower = (card.place?.title ?? "").toLowerCase();
  return SKELETON_PREFIXES.some((s) => lower.startsWith(s));
}

/** Returns true for any card that has a linked place with coords and isn't a skeleton placeholder. */
export function isRealPlace(card: Card): boolean {
  return (
    card.place != null &&
    card.place.lat != null &&
    card.place.lng != null &&
    !isSkeletonCard(card) &&
    // No travel on the trip map (Brennan, 12 Nov 2026: the dashed lines, car
    // discs and station pins were "too much"): no pin, so no line either.
    !isTravelLeg(card)
  );
}

/**
 * The points the journey map opens framed on: every pin, less a flight pin far
 * from every stop (framePins), and where each drawn travel leg starts.
 */
export function journeyCoords(pinned: Card[], all: Card[] = pinned): [number, number][] {
  const framed = framePins(pinned.filter(isRealPlace).map((c) => ({
    lat: c.place!.lat!, lng: c.place!.lng!,
    isFlight: c.place?.sub_type === "flight_arrival" || c.place?.sub_type === "flight_departure",
  })));
  return [
    ...framed.map(({ lng, lat }) => [lng, lat] as [number, number]),
    ...legStarts(legLines(all.filter((c) => !!c.day_id && c.status === "in_itinerary" && isRealPlace(c)))),
  ];
}
