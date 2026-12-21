import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { monthTitle } from "./monthTitle";

describe("the phone day header says the month", () => {
  it("just the month, whatever the day", () => {
    expect(monthTitle("2027-09-04")).toBe("September");
    expect(monthTitle("2027-08-31")).toBe("August");
    expect(monthTitle("2027-09-01T00:00:00")).toBe("September");
    expect(monthTitle("nonsense")).toBe("");
  });

  // The month moved to the day bar under the map (21 Dec 2026), at its left, the List/Day
  // switch at the far right of the same bar.
  it("the day bar under the map shows it, at its left", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components", "day", "DayViewClient.tsx"), "utf8");
    expect(src).toMatch(/\{monthTitle\(dayWithCards\.date\)\}/);
    const bar = src.slice(src.indexOf("<div data-day-bar"));
    expect(bar.indexOf("{monthTitle(dayWithCards.date)}")).toBeLessThan(bar.indexOf('data-testid="day-view-toggle"'));
  });
});
