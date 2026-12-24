import { describe, it, expect } from "vitest";
import { coverFrom, inView, centreOffset } from "./pulse";

/** Where a Find save lands (1 Oct 2026): the map glides only when the place is hidden, then rings it. */

const map = { left: 800, top: 64, right: 1500, bottom: 900 }; // the week's map pane on a computer
const phone = { left: 0, top: 0, right: 390, bottom: 844 };

describe("what the Find sheet hides", () => {
  it("beside the map, over the week: nothing", () => {
    expect(coverFrom(map, { left: 390, top: 76, right: 790, bottom: 888 })).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });
  it("inside a widened map, on the left: its width", () => {
    expect(coverFrom(map, { left: 812, top: 76, right: 1212, bottom: 888 })).toEqual({ top: 0, right: 0, bottom: 0, left: 412 });
  });
  it("the phone's half sheet: the bottom half", () => {
    expect(coverFrom(phone, { left: 0, top: 422, right: 390, bottom: 844 })).toEqual({ top: 0, right: 0, bottom: 422, left: 0 });
  });
  it("no sheet: nothing", () => {
    expect(coverFrom(map, null).bottom).toBe(0);
  });
});

describe("in view", () => {
  const cover = { top: 0, right: 0, bottom: 422, left: 0 };
  it("above the half sheet is seen; under it is not", () => {
    expect(inView({ x: 200, y: 200 }, 390, 844, cover)).toBe(true);
    expect(inView({ x: 200, y: 600 }, 390, 844, cover)).toBe(false);
    expect(inView({ x: 200, y: 410 }, 390, 844, cover)).toBe(false); // inside the margin
  });
  it("the glide centres the place in the uncovered part", () => {
    expect(centreOffset(cover)).toEqual([0, -211]);
    expect(centreOffset({ top: 0, right: 0, bottom: 0, left: 412 })).toEqual([206, 0]);
  });
});
