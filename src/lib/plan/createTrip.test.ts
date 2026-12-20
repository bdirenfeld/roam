import { describe, expect, it } from "vitest";
import { picksNeeded, pickPlaces, MAX_PICKS, MAX_TODO, widerLabels, draftCentre } from "./createTrip";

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
  it("a 14-night stay asks for enough things to do for every day, not one search worth (Lisbon, 20 Dec 2026)", () => {
    expect(picksNeeded(14, 0, false).todo).toBe(56);
    expect(picksNeeded(14, 0, false).todo).toBeGreaterThan(MAX_PICKS);
  });
  it("never more than every kind searched once", () => {
    expect(picksNeeded(40, 0, false).todo).toBe(MAX_TODO);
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

// Brennan picked "Madagascar, Yaoundé, Cameroon" and then typed Madagascar: both planned nothing (19 Dec 2026).
describe("too narrow or too wide a destination still gets a first draft (20 Dec 2026)", () => {
  const g = (id: string, lat: number, lng: number) => ({ placeId: id, name: id, rating: 4.6, reviews: 500, lat, lng });

  it("searches broader names when the narrow one finds nothing", () => {
    expect(widerLabels("Madagascar, Yaoundé, Cameroon")).toEqual(["Madagascar, Yaoundé, Cameroon", "Yaoundé, Cameroon", "Cameroon"]);
    expect(widerLabels("Rome")).toEqual(["Rome"]);
  });

  it("a country: centres the draft where most of the sights are (Antananarivo), not the empty middle", () => {
    const middle = { lat: -18.77, lng: 46.87 };
    const results = [
      g("tana1", -18.91, 47.52), g("tana2", -18.88, 47.51), g("tana3", -18.93, 47.53), g("tana4", -18.87, 47.5),
      g("nosybe1", -13.33, 48.26), g("nosybe2", -13.4, 48.29),
      g("morondava", -20.25, 44.42),
    ];
    const c = draftCentre(results, middle, 8);
    expect(Math.abs(c.lat - -18.9)).toBeLessThan(0.1);
    expect(pickPlaces(results, new Set(), 8, c).map((r) => r.placeId).sort()).toEqual(["tana1", "tana2", "tana3", "tana4"]);
  });

  it("a city with its sights around it keeps its own centre (Rome)", () => {
    const rome = { lat: 41.9, lng: 12.5 };
    const results = [g("a", 41.9, 12.49), g("b", 41.89, 12.48), g("c", 41.91, 12.47), g("pisa", 43.72, 10.4), g("pisa2", 43.71, 10.39), g("pisa3", 43.73, 10.41), g("pisa4", 43.72, 10.42)];
    expect(draftCentre(results, rome, 8)).toEqual(rome);
  });

  it("no results: the base", () => {
    expect(draftCentre([], { lat: 1, lng: 2 }, 5)).toEqual({ lat: 1, lng: 2 });
  });
});
