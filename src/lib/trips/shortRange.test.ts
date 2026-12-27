import { describe, it, expect } from "vitest";
import { shortRange } from "./shortRange";

describe("shortRange", () => {
  it("writes the dates in plain words, not capitals", () => {
    expect(shortRange("2027-08-24", "2027-09-05")).toBe("Aug 24 – Sep 5");
  });
  it("keeps both months when they are the same", () => {
    expect(shortRange("2027-03-14", "2027-03-17")).toBe("Mar 14 – Mar 17");
  });
  it("reads the day as written, whatever the time zone", () => {
    expect(shortRange("2027-01-01", "2027-01-01")).toBe("Jan 1 – Jan 1");
  });
});
