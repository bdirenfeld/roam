import { describe, it, expect } from "vitest";
import { googleBody, readBody, searchKeyParts } from "./request";

describe("one search's request", () => {
  it("needs words and a spot, and trims the words", () => {
    expect(readBody({ q: "  pizza   place ", lat: 43, lng: 10 })).toMatchObject({ q: "pizza place", radius: 15000, box: null });
    expect(readBody({ q: "p", lat: 43, lng: 10 })).toBeNull();
    expect(readBody({ q: "pizza", lat: "43", lng: 10 })).toBeNull();
    expect(readBody(null)).toBeNull();
  });
  it("stays inside the map when it was moved, else leans to the spot", () => {
    const b = readBody({ q: "pizza", lat: 43, lng: 10, box: { s: 42, w: 9, n: 43, e: 10 } })!;
    expect(googleBody(b)).toHaveProperty("locationRestriction");
    expect(googleBody({ ...b, box: null })).toHaveProperty("locationBias");
    expect(readBody({ q: "pizza", lat: 43, lng: 10, box: { s: 43, w: 9, n: 42, e: 10 } })!.box).toBeNull();
  });
  it("shares an answer between neighbours, not between towns", () => {
    const k = (lat: number) => searchKeyParts(readBody({ q: "pizza", lat, lng: 10 })!).join();
    expect(k(43.841)).toBe(k(43.842));
    expect(k(43.84)).not.toBe(k(43.9));
  });
});
