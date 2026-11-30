import { describe, it, expect } from "vitest";
import { cityOf } from "./predictions";

describe("cityOf (30 Nov 2026): the town for \"Start a new trip · Kyoto\"", () => {
  it("prefers the locality, then the postal town, then the region, then the country", () => {
    expect(cityOf([{ long_name: "Fushimi Ward", types: ["sublocality"] }, { long_name: "Kyoto", types: ["locality"] }, { long_name: "Japan", types: ["country"] }])).toBe("Kyoto");
    expect(cityOf([{ long_name: "Bath", types: ["postal_town"] }])).toBe("Bath");
    expect(cityOf([{ long_name: "Tuscany", types: ["administrative_area_level_1"] }, { long_name: "Italy", types: ["country"] }])).toBe("Tuscany");
    expect(cityOf([{ long_name: "Monaco", types: ["country"] }])).toBe("Monaco");
    expect(cityOf(undefined)).toBe("");
  });
});
