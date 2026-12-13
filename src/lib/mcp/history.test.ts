import { describe, it, expect } from "vitest";
import { pastTripsNear, visitedBefore, visitLine, visitsOf, type HistCard, type HistTrip } from "./history";

const nyc = { lat: 40.7128, lng: -74.006 };
const trips: HistTrip[] = [
  { id: "ny26", title: "New York", destination: "New York, NY, USA", destination_lat: nyc.lat, destination_lng: nyc.lng, start_date: "2026-07-23", end_date: "2026-07-26" },
  { id: "conf", title: "Welcome Conference — New York", destination: "New York, NY", destination_lat: nyc.lat, destination_lng: nyc.lng, start_date: "2027-10-03", end_date: "2027-10-06" },
  { id: "rome", title: "Rome", destination: "Rome, Italy", destination_lat: 41.9, destination_lng: 12.5, start_date: "2026-04-22", end_date: "2026-04-28" },
  { id: "gone", title: "Old NYC", destination: "New York", destination_lat: nyc.lat, destination_lng: nyc.lng, start_date: "2025-01-01", end_date: "2025-01-03", archived: true },
];
const place = (title: string, type: string, g: string | null) => ({ title, type, sub_type: type === "food" ? "restaurant" : "self_directed", google_place_id: g });

describe("traveller history (12 Dec 2026)", () => {
  it("finds the earlier New York trip for the conference, not Rome, the archived one or itself", () => {
    expect(pastTripsNear({ id: "conf", lat: nyc.lat, lng: nyc.lng, start_date: "2027-10-03" }, trips).map((t) => t.id)).toEqual(["ny26"]);
  });
  it("lists the places and restaurants they went to, once each, and leaves out hotels, travel and map ideas", () => {
    const past = pastTripsNear({ id: "conf", lat: nyc.lat, lng: nyc.lng, start_date: "2027-10-03" }, trips);
    const cards: HistCard[] = [
      { trip_id: "ny26", day_id: "a", place_id: "p1", status: "in_itinerary", place: place("The Met", "activity", "g-met") },
      { trip_id: "ny26", day_id: "b", place_id: "p1", status: "in_itinerary", place: place("The Met", "activity", "g-met") },
      { trip_id: "ny26", day_id: "a", place_id: "p2", status: "in_itinerary", place: place("Katz's", "food", "g-katz") },
      { trip_id: "ny26", day_id: "a", place_id: "p3", status: "in_itinerary", details: { check_out: "x" }, place: { title: "Hotel", type: "logistics", sub_type: "hotel", google_place_id: "g-h" } },
      { trip_id: "ny26", day_id: null, place_id: "p4", status: "on_map", place: place("MoMA", "activity", "g-moma") },
      { trip_id: "ny26", day_id: "b", place_id: "p5", status: "in_itinerary", archived: true, place: place("Top of the Rock", "activity", "g-top") },
      { trip_id: "rome", day_id: "r", place_id: "p6", status: "in_itinerary", place: place("Colosseum", "activity", "g-col") },
    ];
    const v = visitsOf(past, cards, new Map([["a", "2026-07-24"], ["b", "2026-07-25"]]));
    expect(v.map((x) => [x.place, x.date])).toEqual([["The Met", "2026-07-24"], ["Katz's", "2026-07-24"]]);
    expect(visitLine(v[0])).toBe("went on New York (2026-07-24)");
    // A new place row for the same Google place still counts as a repeat.
    expect(visitedBefore(v, { place_id: "other-row", google_place_id: "g-katz" })?.place).toBe("Katz's");
    expect(visitedBefore(v, { place_id: "p9", google_place_id: "g-new" })).toBeNull();
  });
  it("matches by destination name when a trip has no map point", () => {
    expect(pastTripsNear({ destination: "rome, italy", lat: null, lng: null, start_date: "2027-01-01" }, trips).map((t) => t.id)).toEqual(["rome"]);
  });
});
