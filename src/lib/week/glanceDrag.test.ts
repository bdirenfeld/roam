import { describe, it, expect } from "vitest";
import { pointAt, glanceMoved, glanceResized, glanceWrite, glanceLine, type GlanceGeometry } from "./glanceDrag";

// Japan, Apr 3–7 2028, as the sideways week draws it on a phone 812 wide: 8 am to 10 pm.
const geo: GlanceGeometry = { left: 0, top: 0, scrollLeft: 0, scrollTop: 0, gutter: 42, topH: 40, colW: 168, pph: 30, from: 8, days: 5 };
const kyukyodo = { start: 14 * 60, end: 15 * 60 };
const ghibli = { start: 12 * 60, end: 14 * 60 + 30 };

describe("moving and resizing on the sideways week (20 Dec 2026)", () => {
  it("finds the day and minute under the finger, with the week scrolled", () => {
    expect(pointAt(42 + 168 + 10, 40 + 30 * 3, geo)).toEqual({ day: 1, min: 11 * 60 });
    expect(pointAt(42 + 10, 40, { ...geo, scrollLeft: 168 * 3, scrollTop: 60 })).toEqual({ day: 3, min: 10 * 60 });
    expect(pointAt(5000, 40, geo).day).toBe(4); // past the last day stays on it
  });

  it("a lifted stop keeps its length and lands on the half hour", () => {
    // Grabbed 10 minutes into Kyukyodo, let go at 4:37 pm.
    expect(glanceMoved(kyukyodo, 10, 16 * 60 + 37, 8, 22)).toEqual({ start: 16 * 60 + 30, end: 17 * 60 + 30 });
  });

  it("a stop can't be pushed off either end of the day", () => {
    expect(glanceMoved(kyukyodo, 0, 6 * 60, 8, 22)).toEqual({ start: 8 * 60, end: 9 * 60 });
    expect(glanceMoved(kyukyodo, 0, 23 * 60, 8, 22)).toEqual({ start: 21 * 60, end: 22 * 60 });
  });

  it("dragging the bottom edge changes the end, never under half an hour", () => {
    expect(glanceResized("bottom", ghibli, 15 * 60 + 40, 8, 22)).toEqual({ start: 12 * 60, end: 15 * 60 + 30 });
    expect(glanceResized("bottom", ghibli, 11 * 60, 8, 22)).toEqual({ start: 12 * 60, end: 12 * 60 + 30 });
  });

  it("dragging the top edge changes the start, never past half an hour before the end", () => {
    expect(glanceResized("top", ghibli, 11 * 60 + 20, 8, 22)).toEqual({ start: 11 * 60 + 30, end: 14 * 60 + 30 });
    expect(glanceResized("top", ghibli, 16 * 60, 8, 22)).toEqual({ start: 14 * 60, end: 14 * 60 + 30 });
  });

  it("a stop with no end keeps none when moved, and gets one when its bottom is dragged", () => {
    const t = { start: 10 * 60, end: 10 * 60 + 45 };
    expect(glanceWrite("d2", t, true, "move")).toEqual({ day_id: "d2", start_time: "10:00:00", end_time: null });
    expect(glanceWrite("d2", { start: 600, end: 690 }, true, "bottom")).toEqual({ day_id: "d2", start_time: "10:00:00", end_time: "11:30:00" });
    expect(glanceWrite("d2", t, false, "move").end_time).toBe("10:45:00");
  });

  it("says what happened the way the computer week does", () => {
    const dates = ["2028-04-03", "2028-04-04"];
    expect(glanceLine("move", "Kyukyodo", "2028-04-04", dates, { start: 990, end: 1050 })).toBe("Moved to Tue 4 4:30pm");
    expect(glanceLine("bottom", "Ghibli Museum", "2028-04-05", dates, { start: 720, end: 930 })).toBe("Ghibli Museum now ends 3:30pm");
    expect(glanceLine("top", "Ghibli Museum", "2028-04-05", dates, { start: 690, end: 870 })).toBe("Ghibli Museum now starts 11:30am");
  });
});
