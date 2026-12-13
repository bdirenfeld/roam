import { describe, it, expect } from "vitest";
import { followStayNights, stayNightsOf, staySpans } from "./stayNights";
import { defaultAssumptions } from "./model";

describe("accommodation nights come from the stays (12 Dec 2026, Welcome Conference New York)", () => {
  it("a 3-night stay after the start moved from Oct 4 to Oct 3 is 3 nights, not the saved 2", () => {
    const n = stayNightsOf([{ checkIn: "2027-10-03", checkOut: "2027-10-06" }], "2027-10-03", "2027-10-06");
    expect(n).toBe(3);
    const saved = { ...defaultAssumptions(2, 2), nightlyRate: 412.5 };
    const next = followStayNights(saved, n);
    expect(next.nights).toBe(3);
    expect(next.days).toBe(3);
    expect(next.nightlyRate).toBe(412.5);
  });
  it("overlapping stays count each night once (Japan 2028's two stays both cover Apr 14)", () => {
    expect(stayNightsOf([
      { checkIn: "2028-04-02", checkOut: "2028-04-08" }, { checkIn: "2028-04-08", checkOut: "2028-04-10" },
      { checkIn: "2028-04-10", checkOut: "2028-04-15" }, { checkIn: "2028-04-14", checkOut: "2028-04-15" },
    ], "2028-04-01", "2028-04-15")).toBe(13);
  });
  it("nights outside the trip's dates don't count, and a same-day 'stay' has none", () => {
    expect(stayNightsOf([{ checkIn: "2027-03-12", checkOut: "2027-03-17" }, { checkIn: "2027-03-17", checkOut: "2027-03-17" }], "2027-03-14", "2027-03-17")).toBe(3);
  });
  it("a count typed on the Budget page wins, and no stays leaves the count alone", () => {
    const typed = { ...defaultAssumptions(2, 2), nightsTyped: true };
    expect(followStayNights(typed, 3).nights).toBe(2);
    expect(followStayNights(defaultAssumptions(2, 2), 0).nights).toBe(2);
  });
  it("days the user set apart from nights are left alone", () => {
    const a = { ...defaultAssumptions(2, 2), days: 6 };
    expect(followStayNights(a, 3)).toMatchObject({ nights: 3, days: 6 });
  });
  it("staySpans reads check-in from the card's day and skips ideas", () => {
    const days = [{ id: "d1", date: "2027-10-03" }, { id: "d2", date: "2027-10-04" }];
    expect(staySpans(days, [
      { day_id: "d1", status: "in_itinerary", details: { check_out: "2027-10-06" } },
      { day_id: "d2", status: "in_itinerary", details: { title: "dinner" } },
      { day_id: "d2", status: "interested", details: { check_out: "2027-10-05" } },
    ])).toEqual([{ checkIn: "2027-10-03", checkOut: "2027-10-06" }]);
  });
});
