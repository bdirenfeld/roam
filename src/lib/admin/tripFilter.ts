/** The filters on Trips (24 Dec 2026). A filter that can't tell trips on a list apart isn't offered there. */
import { tripInList, type Trip } from "./model";
import { daysBetween } from "./period";

export const TRIP_ATTRS = ["Country", "Leaves", "Missing", "Days planned", "Travellers"] as const;
export type TripAttr = (typeof TRIP_ATTRS)[number];
export type TripPicks = Partial<Record<TripAttr, string>>;

const LEAVES = ["Next 2 weeks", "Next 3 months", "Later"], MISSING = ["Flights", "Place to stay"], DAYS = ["None", "Some", "All"], PEOPLE = ["1", "2", "3", "4 or more"];
const OVER = ["Past", "Archived"];

export const attrsFor = (list: string): TripAttr[] =>
  TRIP_ATTRS.filter((a) => !(OVER.includes(list) && (a === "Leaves" || a === "Missing")) && !(list === "Away now" && a === "Leaves") && !(list === "No dates" && (a === "Leaves" || a === "Days planned")));

function has(t: Trip, a: TripAttr, v: string, today: string): boolean {
  switch (a) {
    case "Country": return t.country === v;
    case "Leaves": {
      const d = t.start ? daysBetween(today, t.start) : -1;
      return d >= 0 && (v === "Next 2 weeks" ? d <= 14 : v === "Next 3 months" ? d <= 92 : d > 92);
    }
    // On a cruise the ship is the stay. A trip that is over isn't missing anything.
    case "Missing": return t.phase !== "Past" && (v === "Flights" ? !t.flight : !t.stay && !t.ship);
    case "Days planned": return v === (!t.filled ? "None" : t.empty ? "Some" : "All");
    case "Travellers": return t.party != null && (v === "4 or more" ? t.party >= 4 : String(t.party) === v);
  }
}

/** On this list, and through every filter this list offers. */
export const tripShows = (t: Trip, list: string, picks: TripPicks, today: string): boolean =>
  tripInList(t, list, today) && attrsFor(list).every((a) => !picks[a] || has(t, a, picks[a]!, today));

export const pickedOn = (list: string, picks: TripPicks): number => attrsFor(list).filter((a) => picks[a]).length;

/** What each filter can be set to: the countries on this list, and never a filter with nothing to choose. */
export function choicesFor(trips: Trip[], list: string, picks: TripPicks, today: string): { a: TripAttr; of: string[] }[] {
  const here = trips.filter((t) => tripInList(t, list, today));
  return attrsFor(list).map((a) => {
    const all = a === "Country" ? Array.from(new Set(here.map((t) => t.country).filter(Boolean))).sort() : a === "Leaves" ? LEAVES : a === "Missing" ? MISSING : a === "Days planned" ? DAYS : PEOPLE;
    return { a, of: all.filter((v) => v === picks[a] || here.some((t) => has(t, a, v, today))).concat(picks[a] && !all.includes(picks[a]!) ? [picks[a]!] : []) };
  }).filter((x) => x.of.length > 0);
}
