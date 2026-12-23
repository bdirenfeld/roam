import { describe, expect, it } from "vitest";
import { goodFriday, hasHolidays, holidaysFor } from "./holidays";
import { computeOpenWindows, isoOf } from "./openWindows";
import { SCHOOL_CALENDAR } from "./schoolCalendar";

const from = new Date(2026, 11, 23), to = new Date(2027, 10, 30);
const windows = (country: string | null, trips: { start_date: string; end_date: string }[] = []) =>
  computeOpenWindows({ trips, travelWindows: [], todayD: from, winEnd: to, calendar: holidaysFor(country, from, to) })
    .map((w) => `${w.name} ${isoOf(w.start)} ${isoOf(w.end)} ${w.days}`);

describe("long weekends from the home country", () => {
  it("Good Friday falls where it falls", () => {
    expect([2026, 2027, 2028, 2030, 2038].map((y) => isoOf(goodFriday(y)))).toEqual(["2026-04-03", "2027-03-26", "2028-04-14", "2030-04-19", "2038-04-23"]);
  });
  it("Canada, the year ahead", () => {
    expect(windows("Canada")).toEqual([
      "Christmas 2026-12-25 2026-12-28 4", "New Year’s Day 2027-01-01 2027-01-03 3", "Easter 2027-03-26 2027-03-28 3",
      "Victoria Day 2027-05-22 2027-05-24 3", "Labour Day 2027-09-04 2027-09-06 3", "Thanksgiving 2027-10-09 2027-10-11 3",
    ]);
  });
  it("the United States, Thanksgiving with its Friday", () => {
    const us = windows("USA");
    expect(us).toContain("Thanksgiving 2027-11-25 2027-11-28 4");
    expect(us).toContain("Memorial Day 2027-05-29 2027-05-31 3");
    expect(us).toContain("Fourth of July 2027-07-03 2027-07-05 3");
    expect(us).toContain("Juneteenth 2027-06-18 2027-06-20 3");
  });
  it("a weekend already covered by a journey is not offered", () => {
    expect(windows("Canada", [{ start_date: "2027-05-20", end_date: "2027-05-25" }]).join()).not.toContain("Victoria Day");
  });
  it("no country, or one we don't have yet: nothing made up", () => {
    expect([hasHolidays(null), hasHolidays("Portugal"), hasHolidays("canadian"), hasHolidays("America")]).toEqual([false, false, true, true]);
    expect(windows(null)).toEqual([]);
    expect(windows("Portugal")).toEqual([]);
  });
  it("the school calendar still gives his own windows, Easter by name", () => {
    const names = computeOpenWindows({ trips: [], travelWindows: [], todayD: from, winEnd: to, calendar: SCHOOL_CALENDAR }).map((w) => w.name);
    expect(names).toEqual(["Winter break", "PA day", "Family Day", "March break", "Easter", "Victoria Day", "PA day", "Summer break"]);
  });
});
