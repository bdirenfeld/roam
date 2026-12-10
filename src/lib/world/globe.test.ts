import { describe, it, expect } from "vitest";
import { fitZoom, globeRadius } from "./globe";

describe("the world map's globe fits the screen", () => {
  it("keeps the phone's upright zoom", () => expect(fitZoom(375, 812)).toBeCloseTo(1.1, 1));
  it("held sideways, the whole globe fits the height", () => {
    const z = fitZoom(812, 375);
    expect(2 * globeRadius(z)).toBeLessThan(375);
    expect(2 * globeRadius(z)).toBeGreaterThan(375 * 0.85);
  });
  it("a computer keeps its zoom", () => expect(fitZoom(1440, 836)).toBe(1.9));
  it("a box with no height yet does not shrink the globe to a dot", () => expect(fitZoom(1280, 0)).toBe(1.9));
});
