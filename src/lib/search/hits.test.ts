import { describe, it, expect } from "vitest";
import { FIELD_MASK, kindOf, toHit } from "./hits";

const g = { id: "x1", displayName: { text: "Gigi Trattoria" }, primaryType: "italian_restaurant", types: ["italian_restaurant", "restaurant", "food"], location: { latitude: 43.8, longitude: 10.5 }, businessStatus: "OPERATIONAL", menuForChildren: true, allowsDogs: false, photos: [{ name: "places/x1/photos/REF1" }] };

describe("a Google place as Roam keeps it", () => {
  it("keeps what Google says, yes or no, and leaves the rest unknown", () => {
    const h = toHit(g)!;
    expect(h.facts).toEqual({ menuForChildren: true, allowsDogs: false });
    expect(h.photoRefs).toEqual(["REF1"]);
    expect(h.price).toBeNull();
    expect(["INEXPENSIVE", "MODERATE", "EXPENSIVE", "VERY_EXPENSIVE", "FREE"].map((l) => toHit({ ...g, priceLevel: `PRICE_LEVEL_${l}` })!.price)).toEqual([1, 2, 3, 4, null]);
  });
  it("drops a place shut for good, or with nowhere to pin", () => {
    expect(toHit({ ...g, businessStatus: "CLOSED_PERMANENTLY" })).toBeNull();
    expect(toHit({ ...g, location: undefined })).toBeNull();
  });
  it("asks Google for opening hours and the facts", () => {
    expect(FIELD_MASK).toContain("places.regularOpeningHours");
    expect(FIELD_MASK).toContain("places.outdoorSeating");
  });
  it("saves each as Roam's own kind", () => {
    const k = (primary: string, types: string[] = [], name = "X") => Object.values(kindOf({ primary, types, name })).join("/");
    expect(k("italian_restaurant")).toBe("food/restaurant");
    expect(k("ice_cream_shop", ["ice_cream_shop", "store", "food"])).toBe("food/dessert");
    expect(k("playground")).toBe("activity/park");
    expect(k("supermarket")).toBe("logistics/grocery");
    expect(k("art_museum")).toBe("activity/museum");
    expect(k("", ["museum", "tourist_attraction"])).toBe("activity/museum");
    expect(Object.values(kindOf({ primary: "stadium", types: ["stadium"], name: "Arena", title: "Mannarino" })).join("/")).toBe("activity/event");
    expect(k("made_up_type", ["point_of_interest"])).toBe("activity/self_directed");
  });
});
