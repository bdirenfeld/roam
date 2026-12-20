import { describe, it, expect } from "vitest";
import { draftDays } from "./draftRows";
import { paceDays } from "./pace";
import { createDays } from "./startHere";

// One city of several (lib/trip/cities, 20 Dec 2026): Rome's last day before
// the move to Florence is a full day in Rome, not the day home.
const days = [1, 2, 3, 4, 5].map((n) => ({ id: `d${n}`, date: `2027-07-0${n + 2}`, day_number: n }));

describe("a city that is not the journey's last", () => {
  it("its last day is a whole day; the journey's last day stays half", () => {
    const shut = draftDays(days, []);
    const open = draftDays(days, [], true);
    expect(shut[4].free).toBe(0.5);
    expect(open[4].free).toBe(1);
    expect(open[0].free).toBe(0.5); // the arrival still is a travel day
  });

  it("pace does not keep it near home", () => {
    const shut = paceDays(draftDays(days, []), false);
    const open = paceDays(draftDays(days, [], true), false, true);
    expect(shut.nearOnly.has("d5")).toBe(true);
    expect(open.nearOnly.has("d5")).toBe(false);
    expect(open.days[4].free).toBe(1);
  });

  it("Plan it for me can fill it", () => {
    expect(createDays(days, [], false)).not.toContain("d5");
    expect(createDays(days, [], false, true)).toContain("d5");
  });
});
