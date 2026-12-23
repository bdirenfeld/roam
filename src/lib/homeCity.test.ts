import { describe, expect, it } from "vitest";
import { homeCityFrom, homeCityLabel, homeCityRow, readHomeCity, regionFor } from "./homeCity";

const toronto = { name: "Toronto", region: "Ontario", country: "Canada", lat: 43.65, lng: -79.38 };

describe("home city", () => {
  it("reads what was saved, and nothing else", () => {
    expect(readHomeCity(toronto)).toEqual(toronto);
    for (const bad of [null, undefined, "Toronto", {}, { name: "" }, { name: "X", lat: "1", lng: 2 }]) expect(readHomeCity(bad)).toBeNull();
  });
  it("comes from the place picked, by its town", () => {
    expect(homeCityFrom({ placeId: "g", types: [], name: "City of Toronto", address: "", lat: 43.65, lng: -79.38, city: "Toronto", region: "Ontario", country: "Canada" })).toEqual(toronto);
  });
  it("is written with its province, or its country where that says more", () => {
    expect(homeCityLabel(toronto)).toBe("Toronto, Ontario");
    expect(homeCityLabel({ ...toronto, name: "New York", region: "New York", country: "United States" })).toBe("New York, United States");
    expect(homeCityLabel({ ...toronto, name: "Singapore", region: "", country: "Singapore" })).toBe("Singapore");
  });
  it("saving it fills in the country", () => {
    expect(homeCityRow(toronto)).toEqual({ home_city: toronto, home_country: "Canada" });
    expect(homeCityRow({ ...toronto, country: "" })).not.toHaveProperty("home_country");
  });
  it("its province counts only while the home country agrees", () => {
    expect([regionFor(toronto, "Canada"), regionFor(toronto, "canadian"), regionFor(toronto, null), regionFor(toronto, "Portugal"), regionFor(null, "Canada")]).toEqual(["Ontario", "Ontario", "Ontario", null, null]);
  });
});
