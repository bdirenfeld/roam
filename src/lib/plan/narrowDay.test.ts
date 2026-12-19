import { describe, it, expect } from "vitest";
import { narrowDayHref } from "./narrowDay";

const days = [
  { id: "d1", date: "2027-07-25" },
  { id: "d2", date: "2027-07-26" },
  { id: "d3", date: "2027-07-27" },
];

describe("narrowDayHref: a narrow screen leaves the week for the phone's day", () => {
  it("opens the day asked for", () => {
    expect(narrowDayHref("t", days, "d2")).toBe("/trips/t/days/d2?narrow=1");
  });
  it("without one, opens the first day of a trip still to come", () => {
    expect(narrowDayHref("t", days, null)).toBe("/trips/t/days/d1?narrow=1");
  });
  it("ignores a day that is not on this trip", () => {
    expect(narrowDayHref("t", days, "elsewhere")).toBe("/trips/t/days/d1?narrow=1");
  });
  it("a trip with no days has nowhere to go", () => {
    expect(narrowDayHref("t", [], null)).toBeNull();
  });
  it("always says narrow, so the day page does not send it back to the week", () => {
    expect(narrowDayHref("t", days, "d3")).toMatch(/\?narrow=1$/);
  });
});
