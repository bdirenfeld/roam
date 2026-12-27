import { describe, it, expect } from "vitest";
import { shortRange } from "./shortRange";

describe("shortRange", () => {
  it("writes the dates in plain words, not capitals, with the year at the end", () => {
    expect(shortRange("2027-08-24", "2027-09-05")).toBe("Aug 24 – Sep 5, 2027");
  });
  it("keeps both months when they are the same", () => {
    expect(shortRange("2027-03-14", "2027-03-17")).toBe("Mar 14 – Mar 17, 2027");
  });
  it("gives each end its own year when the journey crosses New Year", () => {
    expect(shortRange("2027-12-28", "2028-01-03")).toBe("Dec 28, 2027 – Jan 3, 2028");
  });
  it("reads the day as written, whatever the time zone", () => {
    expect(shortRange("2027-01-01", "2027-01-01")).toBe("Jan 1 – Jan 1, 2027");
  });
});
