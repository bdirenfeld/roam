import { describe, it, expect } from "vitest";
import { continentOf, countryOf, fxPlaces, milestones, pickMilestone, readSeen, type FxPlace } from "./milestones";

const HOME = { lat: 43.76, lng: -79.41 }; // North York
const TODAY = "2026-12-09";
const trip = (id: string, destination: string, lat: number, lng: number, start: string, end: string, extra: Record<string, unknown> = {}) =>
  ({ id, title: destination, destination, destination_lat: lat, destination_lng: lng, start_date: start, end_date: end, archived: false, party_size: 1, ...extra });

describe("which continent and country a place is in", () => {
  it("puts real places on the right continent", () => {
    expect(continentOf(41.9, 12.5)).toBe("Europe"); // Rome
    expect(continentOf(64.1, -21.9)).toBe("Europe"); // Reykjavík
    expect(continentOf(35.7, 139.7)).toBe("Asia"); // Tokyo
    expect(continentOf(-13.5, -72)).toBe("South America"); // Cusco
    expect(continentOf(12.5, -70)).toBe("South America"); // Aruba
    expect(continentOf(19.4, -99.1)).toBe("North America"); // Mexico City
    expect(continentOf(18.5, -69.9)).toBe("North America"); // Santo Domingo
    expect(continentOf(-33.9, 151.2)).toBe("Oceania"); // Sydney
    expect(continentOf(-33.9, 18.4)).toBe("Africa"); // Cape Town
    expect(continentOf(30.0, 31.2)).toBe("Africa"); // Cairo
    expect(continentOf(25.2, 55.3)).toBe("Asia"); // Dubai
    expect(continentOf(41.0, 28.9)).toBe("Europe"); // Istanbul
    expect(continentOf(-77.8, 166.7)).toBe("Antarctica");
  });
  it("reads the country off the end of the text", () => {
    expect(countryOf("Tuscany, Italy")).toBe("Italy");
    expect(countryOf("Austin, TX")).toBe("United States");
    expect(countryOf("123 Main St, Austin, TX 78701, USA")).toBe("United States");
    expect(countryOf("Whistler, BC")).toBe("Canada");
    expect(countryOf("London, UK")).toBe("United Kingdom");
    expect(countryOf("Paris")).toBeNull();
    expect(countryOf(null)).toBeNull();
  });
});

describe("the world map's moments", () => {
  const trips = [
    trip("rome", "Rome, Italy", 41.9, 12.5, "2019-05-01", "2019-05-10"),
    trip("tokyo", "Tokyo, Japan", 35.7, 139.7, "2025-03-01", "2025-03-14", { party_size: 5 }),
    trip("rome2", "Rome, Italy", 41.9, 12.5, "2026-04-01", "2026-04-08"),
    trip("iceland", "Reykjavík, Iceland", 64.1, -21.9, "2027-03-14", "2027-03-21"),
    trip("local", "Toronto, ON", 43.65, -79.38, "2026-01-01", "2026-01-02"),
  ];
  const wish = [{ id: "w1", name: "Reykjavík", location: "Reykjavík, Iceland", lat: 64.14, lng: -21.94 }, { id: "w2", name: "Rome", location: "Rome, Italy", lat: 41.9, lng: 12.49 }];
  const places = fxPlaces(trips, [], wish, HOME, TODAY);

  it("leaves out home and counts a past journey as been, a future one as booked", () => {
    expect(places.find((p) => p.key === "trip:local")).toBeUndefined();
    expect(places.find((p) => p.key === "trip:rome")?.kind).toBe("been");
    expect(places.find((p) => p.key === "trip:iceland")?.kind).toBe("booked");
  });

  it("finds each moment once, with the right words", () => {
    const all = milestones(places, HOME, TODAY, trips);
    const ids = all.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(all[0]).toMatchObject({ kind: "open", text: "Your travels, 2019 to 2027" });
    expect(all.find((m) => m.id === "country:Italy")?.text).toBe("Italy · your 1st country");
    expect(all.find((m) => m.id === "country:Japan")?.text).toBe("Japan · your 2nd country");
    expect(all.find((m) => m.id === "continent:Asia")?.text).toBe("Asia · continent 2 of 7");
    expect(all.find((m) => m.kind === "back")).toMatchObject({ key: "trip:rome2", text: "Back in Rome · 2nd visit", years: ["2019", "2026"] });
    expect(all.find((m) => m.kind === "booked")).toMatchObject({ key: "trip:iceland", text: "Booked: Reykjavík, 14 Mar" });
    expect(all.find((m) => m.kind === "wishVisited")?.text).toBe("Off the wishlist: Rome");
    expect(all.find((m) => m.kind === "far")).toMatchObject({ key: "trip:tokyo" });
    expect(all.find((m) => m.kind === "together")?.text).toBe("First journey together · 5 people");
    expect(all.find((m) => m.kind === "arctic")).toBeUndefined();
    expect(all.find((m) => m.kind === "south")).toBeUndefined();
    expect(all.find((m) => m.kind === "year")).toBeUndefined(); // not January
  });

  it("replays last year in January", () => {
    const all = milestones(places, HOME, "2027-01-04", trips);
    expect(all.find((m) => m.kind === "year")).toBeUndefined(); // one place in 2026 is not a year
    const two = fxPlaces([...trips, trip("nyc", "New York, NY", 40.7, -74, "2026-06-01", "2026-06-05")], [], [], HOME, "2027-01-04");
    expect(milestones(two, HOME, "2027-01-04").find((m) => m.kind === "year")).toMatchObject({ text: "Your 2026 on the map", year: 2026 });
  });

  it("the first open plays the opening and counts the rest as played; then one new moment per open", () => {
    const all = milestones(places, HOME, TODAY, trips);
    const first = pickMilestone(all, null);
    expect(first.pick?.kind).toBe("open");
    expect(pickMilestone(all, first.seen).pick).toBeNull();
    // A new country later: it plays, once.
    const more = fxPlaces([...trips, trip("cusco", "Cusco, Peru", -13.5, -72, "2026-10-01", "2026-10-10")], [], wish, HOME, TODAY);
    const all2 = milestones(more, HOME, TODAY, trips);
    const next = pickMilestone(all2, first.seen);
    expect(next.pick?.id).toBe("continent:South America");
    const after = pickMilestone(all2, next.seen);
    expect(after.pick?.kind).not.toBe("continent");
    expect(["journeyEnd", "country", "south"]).toContain(after.pick?.kind);
  });

  it("the very first pin plays on an empty map's first add", () => {
    const empty = pickMilestone(milestones([], HOME, TODAY), null);
    expect(empty.pick).toBeNull();
    const one: FxPlace[] = [{ key: "been:a", kind: "been", name: "Lisbon", lat: 38.7, lng: -9.1, country: "Portugal", when: "2018-07-01" }];
    expect(pickMilestone(milestones(one, HOME, TODAY), empty.seen).pick?.kind).toBe("open");
  });

  it("reads the stored record forgivingly", () => {
    expect(readSeen(null)).toBeNull();
    expect(readSeen("not json")).toBeNull();
    expect(readSeen('{"v":1,"played":["open",3]}')).toEqual({ v: 1, played: ["open"] });
  });
});
