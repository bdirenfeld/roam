import { describe, it, expect } from "vitest";
import { fitZoom, globeRadius, detailMinZoom, NAMES_FROM_ZOOM, ROADS_FROM_ZOOM } from "./globe";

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

describe("zooming in turns the globe into a readable map", () => {
  it("hides names and roads on the globe, shows names from country level and roads after", () => {
    expect(detailMinZoom({ id: "country-label", type: "symbol" })).toBe(NAMES_FROM_ZOOM);
    expect(detailMinZoom({ id: "settlement-major-label", type: "symbol", minzoom: 2 })).toBe(NAMES_FROM_ZOOM);
    expect(detailMinZoom({ id: "road-primary", type: "line" })).toBe(ROADS_FROM_ZOOM);
    expect(detailMinZoom({ id: "road-label", type: "symbol" })).toBe(ROADS_FROM_ZOOM);
    expect(NAMES_FROM_ZOOM).toBeLessThan(ROADS_FROM_ZOOM);
  });
  it("never shows a layer earlier than the style does, and leaves land and water alone", () => {
    expect(detailMinZoom({ id: "poi-label", type: "symbol", minzoom: 12 })).toBe(12);
    expect(detailMinZoom({ id: "water", type: "fill" })).toBeNull();
  });
});
