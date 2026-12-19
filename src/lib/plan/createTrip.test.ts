import { describe, expect, it } from "vitest";
import { picksNeeded, pickPlaces, MAX_PICKS } from "./createTrip";

const r = (placeId: string, rating: number | null, reviews: number | null) => ({ placeId, name: placeId, rating, reviews });

describe("picksNeeded", () => {
  it("asks for nothing when the saved places fill the free days", () => {
    expect(picksNeeded(5, 5, false)).toEqual({ todo: 0, food: 0 });
    expect(picksNeeded(5, 4.75, false)).toEqual({ todo: 0, food: 0 });
  });
  it("fills the days left: four a day, three at the gentle pace, one meal a day", () => {
    expect(picksNeeded(5, 2, false)).toEqual({ todo: 12, food: 3 });
    expect(picksNeeded(5, 2, true)).toEqual({ todo: 9, food: 3 });
  });
  it("counts half days", () => {
    expect(picksNeeded(1.5, 0, false)).toEqual({ todo: 6, food: 2 });
  });
  it("never asks Google for more than one search returns", () => {
    expect(picksNeeded(14, 0, false).todo).toBe(MAX_PICKS);
  });
});

describe("pickPlaces", () => {
  it("leaves out places already on the trip, poorly rated ones and ones few people reviewed", () => {
    const out = pickPlaces([r("a", 4.8, 900), r("b", 3.9, 5000), r("c", 4.7, 12), r("d", 4.6, 300)], new Set(["d"]), 5);
    expect(out.map((x) => x.placeId)).toEqual(["a"]);
  });
  it("puts the best first and stops at n", () => {
    const out = pickPlaces([r("few", 4.9, 60), r("many", 4.6, 20000), r("mid", 4.5, 800)], new Set(), 2);
    expect(out.map((x) => x.placeId)).toEqual(["many", "mid"]);
  });
  it("keeps each place once and skips Ticketmaster shows", () => {
    const out = pickPlaces([r("a", 4.8, 900), r("a", 4.8, 900), r("tm:x", 4.9, 900)], new Set(), 5);
    expect(out.map((x) => x.placeId)).toEqual(["a"]);
  });
  it("with a base, only places within 30 km: Google's Italy-wide answer for Rome keeps Rome (19 Dec 2026)", () => {
    const rome = { lat: 41.9028, lng: 12.4964 };
    const at = (id: string, lat: number, lng: number) => ({ ...r(id, 4.7, 90000), lat, lng });
    const out = pickPlaces([at("trevi", 41.9009, 12.4833), at("amalfi", 40.6333, 14.6029), at("venice", 45.438, 12.3359), at("nocoords", 0, 0)].map((x) => (x.placeId === "nocoords" ? { ...x, lat: null, lng: null } : x)), new Set(), 5, rome);
    expect(out.map((x) => x.placeId)).toEqual(["trevi"]);
  });
  it("returns nothing when none are wanted", () => {
    expect(pickPlaces([r("a", 4.8, 900)], new Set(), 0)).toEqual([]);
  });
});
