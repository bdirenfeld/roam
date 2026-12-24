import { describe, it, expect } from "vitest";
import { before, dayNo, daysBetween, isoOf, monthsIn, periodName, presets, shareOf, span, step, within } from "./period";

const T = "2026-12-24", FIRST = "2026-04-16";
describe("admin periods", () => {
  it("spans months, years and chosen dates", () => {
    expect(span("2026-02")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(span("2026")).toEqual(["2026-01-01", "2026-12-31"]);
    expect(within("2026-11-30..2026-12-02", "2026-12-02")).toBe(true);
    expect(within("2026-12", "2026-11-30")).toBe(false);
    expect(monthsIn("2026-11-30..2027-01-02")).toEqual(["2026-11", "2026-12", "2027-01"]);
    expect(step("2026-01", -1)).toBe("2025-12");
    expect(isoOf(dayNo(T))).toBe(T);
    expect(daysBetween("2026-10-31", "2026-11-02")).toBe(2);
  });
  it("compares like with like", () => {
    expect(before("2026-12", T, FIRST)).toBe("2026-11-01..2026-11-24");
    expect(before("2026-11", T, FIRST)).toBe("2026-10-01..2026-10-31");
    expect(before("2026-12-10..2026-12-12", T, FIRST)).toBe("2026-12-07..2026-12-09");
    expect(before("2026-10-01..2026-12-24", T, FIRST)).toBe("2026-07-01..2026-09-24");
    // The 31st has no twin in a short month: the whole month it is.
    expect(before("2026-03", "2026-03-30", "2025-01-01")).toBe("2026-02-01..2026-02-28");
    expect(before(presets(T, FIRST)["All time"], T, FIRST)).toBeNull();
  });
  it("counts only the part of a month in the period", () => {
    expect(shareOf("2026-12", "2026-12", T)).toBe(1);
    expect(shareOf("2026-11-01..2026-11-15", "2026-11", T)).toBe(0.5);
    expect(shareOf("2026-12", "2026-11", T)).toBe(0);
  });
  it("names them", () => {
    expect(periodName("2026-12")).toBe("December 2026");
    expect(periodName("2026-12-01..2026-12-31")).toBe("December 2026");
    expect(periodName("2026-11-30..2026-12-02")).toBe("30 Nov – 2 Dec");
  });
});
