import { describe, it, expect } from "vitest";
import { bandSpots, LABEL_H, labelTop } from "./labelSpot";

// Dad's cruise, Castries (5 Dec 2026): docked at 7:00, the speedboat tour from 7:30. At 40 px an
// hour from 6 AM, the dock line is at 40 and the tour's card starts at 60.
describe("week labels never sit on a plan", () => {
  const tour = { top: 60, height: 157 };
  it("the Docked line moves above the docking time when a plan starts right after it", () => {
    expect(labelTop([42], [tour])).toBe(42); // 42 + 18 = 60: touches, doesn't overlap
    const lateTour = { top: 50, height: 157 };
    expect(labelTop([42, 40 - LABEL_H - 2], [lateTour])).toBe(20);
  });
  it("with no free spot the label is left out", () => {
    expect(labelTop([42, 20], [{ top: 10, height: 100 }])).toBeNull();
    expect(labelTop([-5], [])).toBeNull();
  });
  it("a band offers spots down its length that still fit inside it", () => {
    expect(bandSpots(100, 80)).toEqual([104, 126, 148]);
    expect(bandSpots(0, 10)).toEqual([]);
  });
});
