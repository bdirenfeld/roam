import { describe, it, expect } from "vitest";
import { sameWish, validYear } from "./world";

// The connector's world-map helpers; the tools themselves are tested in tools.test.ts.
describe("the connector's world map helpers", () => {
  it("a wishlist place is the same when Google's id matches or it is within about 5 km", () => {
    const wish = [{ id: "a", lat: 64.14, lng: -21.94, place_id: "g1" }];
    expect(sameWish(wish, "g1", 0, 0)?.id).toBe("a");
    expect(sameWish(wish, "g2", 64.15, -21.95)?.id).toBe("a");
    expect(sameWish(wish, "g2", 41.9, 12.5)).toBeNull();
  });
  it("a year is 1900 to this year, whole", () => {
    const now = new Date("2026-12-09");
    expect(validYear(2019, now)).toBe(2019);
    expect(validYear(2027, now)).toBeNull();
    expect(validYear(1850, now)).toBeNull();
    expect(validYear(2019.5, now)).toBeNull();
    expect(validYear("2019", now)).toBeNull();
  });
});
