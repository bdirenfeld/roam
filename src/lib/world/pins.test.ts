import { describe, expect, it, vi, afterEach } from "vitest";
import { countByKind, kmBetween, shownPins, subCounts, tripPinName, worldPins } from "./pins";

afterEach(() => vi.useRealTimers());

// His journeys and wishlist as the live DB holds them (9 Dec 2026), trimmed to the columns used.
const T = (id: string, title: string, destination: string, lat: number | null, lng: number | null, end: string, archived = false) =>
  ({ id, title, destination, destination_lat: lat, destination_lng: lng, end_date: end, archived });
const TRIPS = [
  T("au", "Australia", "Sydney, NSW, Australia", -33.8688, 151.2093, "2026-02-20"),
  T("cr", "Costa Rica", "Tamarindo, Guanacaste, Costa Rica", 10.2993, -85.8371, "2026-03-12"),
  T("rome", "Rome April 2026", "Rome, Italy", 41.9028, 12.4964, "2026-04-28"),
  T("ny", "New York", "New York, NY, USA", 40.7127753, -74.0059728, "2026-07-26"),
  T("gta", "Last Week of Summer", "Toronto & the GTA", 43.7692014, -79.4587428, "2026-09-04"),
  T("voss", "Chris Voss Training", "Irving, TX, USA", 32.8136151, -96.9546899, "2027-03-17"),
  T("sample", "Sample trip — look around", "Paris, France", 48.8566, 2.3522, "2027-06-10"),
  T("tus", "Tuscany", "Tuscany, Italy", 43.5671153, 10.9807003, "2027-09-05"),
  T("jp", "Japan 2028", "Tokyo, Japan", 35.6764225, 139.650027, "2028-04-15", true),
  T("nowhere", "Somewhere", "", null, null, "2027-01-01"),
];
const WISH = [
  { id: "w1", name: "Bran Castle", lat: 45.515, lng: 25.367 },
  { id: "w2", name: "Budapest", lat: 47.498, lng: 19.04 },
  { id: "w3", name: "No coords", lat: null, lng: null },
];
const HOME = { lat: 43.7615, lng: -79.4111 }; // North York

describe("worldPins", () => {
  it("his map: four been, two booked, the wishlist; home, sample, archived and unplaced journeys left off", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-09T12:00:00"));
    const pins = worldPins(TRIPS, WISH, HOME);
    expect(pins.map((p) => `${p.kind}:${p.name}`)).toEqual([
      "been:Sydney", "been:Tamarindo", "been:Rome", "been:New York",
      "booked:Irving", "booked:Tuscany",
      "wish:Bran Castle", "wish:Budapest",
    ]);
    expect(countByKind(pins)).toEqual({ booked: 2, been: 4, wish: 2 });
    expect(pins[0]).toMatchObject({ key: "trip:au", tripId: "au" });
    expect(pins[6]).toMatchObject({ key: "wish:w1", wishId: "w1" });
  });
  it("without a home, the week in the GTA is a pin too", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-09T12:00:00"));
    expect(worldPins(TRIPS, [], null).some((p) => p.tripId === "gta")).toBe(true);
  });
});

describe("helpers", () => {
  it("names a pin by its destination's first part", () => {
    expect(tripPinName({ title: "Costa Rica", destination: "Tamarindo, Guanacaste, Costa Rica" })).toBe("Tamarindo");
    expect(tripPinName({ title: "Cruise", destination: "Caribbean — roundtrip Bridgetown, Barbados" })).toBe("Caribbean");
    expect(tripPinName({ title: "Somewhere", destination: "" })).toBe("Somewhere");
  });
  it("measures distance on the globe", () => {
    expect(Math.round(kmBetween(43.7615, -79.4111, 40.7128, -74.006))).toBeGreaterThan(540);
    expect(Math.round(kmBetween(43.7615, -79.4111, 40.7128, -74.006))).toBeLessThan(560);
  });
});

// The legend's second level: his wishlist's Google types as the live DB holds them (9 Dec 2026).
const G = (...types: string[]) => ({ details: { types } });
const WISH_TYPED = [
  { id: "a", name: "Ashford Castle", lat: 53.53, lng: -9.28, place: G("establishment", "lodging", "point_of_interest") },
  { id: "b", name: "Bran Castle", lat: 45.51, lng: 25.37, place: G("establishment", "museum", "point_of_interest", "tourist_attraction") },
  { id: "c", name: "Budapest", lat: 47.5, lng: 19.04, place: G("locality", "political") },
  { id: "d", name: "Porto", lat: 41.15, lng: -8.61, place: G("locality", "political") },
  { id: "e", name: "Hoh Rainforest", lat: 47.86, lng: -123.93, place: G("establishment", "park", "point_of_interest", "tourist_attraction", "travel_agency") },
  { id: "f", name: "Koh Samui", lat: 9.51, lng: 100.01, place: G("establishment", "natural_feature") },
  { id: "g", name: "Tuscany", lat: 43.77, lng: 11.25, place: G("administrative_area_level_1", "political") },
  { id: "h", name: "Vietnam", lat: 14.06, lng: 108.28, place: G("country", "political") },
  { id: "i", name: "Sandwich Harbour", lat: -23.37, lng: 14.5, place: null },
];

describe("wishlist kinds", () => {
  const pins = worldPins([], WISH_TYPED, null);
  it("groups his wishlist into the legend's kinds, in legend order", () => {
    expect(subCounts(pins, "wish")).toEqual([
      { sub: "Cities", n: 2 }, { sub: "Regions", n: 1 }, { sub: "Countries", n: 1 },
      { sub: "Nature", n: 2 }, { sub: "Sights", n: 1 }, { sub: "Hotels", n: 1 }, { sub: "Other", n: 1 },
    ]);
  });
  it("shows only the chosen kind and sub-kind", () => {
    const shown = shownPins(pins, new Set(["wish"] as const), new Set(["Nature"] as const));
    expect(shown.map((p) => p.name)).toEqual(["Hoh Rainforest", "Koh Samui"]);
  });
  it("a hidden top-level kind hides its pins whatever the sub-kinds", () => {
    expect(shownPins(pins, new Set(["booked"] as const), new Set(["Cities"] as const))).toEqual([]);
  });
});

describe("been places with no journey", () => {
  const BEEN = [
    { id: "is", name: "Iceland", lat: 64.1466, lng: -21.9426 },
    { id: "rome2", name: "Rome", lat: 41.89, lng: 12.5 }, // the Rome journey's pin is already there
    { id: "otta", name: "Ottawa", lat: 45.4215, lng: -75.6972 },
    { id: "grim", name: "Grimsby", lat: 43.19, lng: -79.56 }, // 65 km from home
  ];
  it("adds a been pin per place, not beside a journey's pin or near home", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-09T12:00:00"));
    const pins = worldPins(TRIPS, [], HOME, BEEN).filter((p) => p.beenId);
    expect(pins.map((p) => [p.name, p.kind])).toEqual([["Iceland", "been"], ["Ottawa", "been"]]);
  });
  it("Been opens into Journeys (filled) and Places (hollow)", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-09T12:00:00"));
    const pins = worldPins(TRIPS, [], HOME, BEEN);
    expect(subCounts(pins, "been")).toEqual([{ sub: "Journeys", n: 4 }, { sub: "Places", n: 2 }]);
    expect(pins.filter((p) => p.kind === "been" && p.hollow).map((p) => p.name)).toEqual(["Iceland", "Ottawa"]);
    expect(shownPins(pins, new Set(["been"] as const), new Set(["Places"])).map((p) => p.name)).toEqual(["Iceland", "Ottawa"]);
  });
});
