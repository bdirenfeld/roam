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

  it("the header shows it, and keeps clear of the List/Day switch", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components", "day", "DayViewClient.tsx"), "utf8");
    expect(src).toMatch(/\{monthTitle\(dayWithCards\.date\)\}/);
    // The centred title area stops short of the back arrow and the two 44px buttons on the right.
    expect(src).toMatch(/absolute inset-y-0 inset-x-\[96px\] flex flex-col items-center justify-center/);
  });
});
