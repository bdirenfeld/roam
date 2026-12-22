import { describe, it, expect } from "vitest";
import { fitZoom, isSideways, pinSize, wallBounds, wallMap, globeRadius, detailMinZoom, NAMES_FROM_ZOOM, ROADS_FROM_ZOOM } from "./globe";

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

describe("a phone held sideways gets a wall map", () => {
  it("knows sideways from upright, and from upright with the keyboard up", () => {
    expect(isSideways(812, 375)).toBe(true);
    expect(isSideways(375, 812)).toBe(false);
    expect(isSideways(375, 420)).toBe(false);
    expect(isSideways(812, 0)).toBe(false);
  });
  it("shows all the land, from the top of Greenland to the foot of South America, with no edge of the map", () => {
    for (const [w, h] of [[812, 375], [915, 412], [740, 360], [900, 345], [640, 340]]) {
      const v = wallMap(w, h);
      const world = 512 * 2 ** v.zoom;
      const half = ((h / world) * 360) / 2;
      expect(v.center[1] + half).toBeGreaterThanOrEqual(82.9);
      expect(v.center[1] + half).toBeLessThanOrEqual(85.001);
      expect(v.center[1] - half).toBeLessThanOrEqual(-55);
      expect(v.center[1] - half).toBeGreaterThanOrEqual(-85.001);
      expect(world).toBeGreaterThanOrEqual(w - 0.001);
    }
  });
});

describe("the wall map stops at its own edges", () => {
  it("has nowhere to go sideways with the whole world in view", () => {
    const v = wallMap(715, 338);
    const [[west, south], [east, north]] = wallBounds(715, 338, v.zoom);
    expect(east - west).toBeLessThan(1);
    expect(v.center[1]).toBeGreaterThanOrEqual(south);
    expect(v.center[1]).toBeLessThanOrEqual(north + 0.001);
  });
  it("zoomed in, the screen reaches the edge and no further", () => {
    const z = 3, degree = (512 * 2 ** z) / 360;
    const [, [east, north]] = wallBounds(715, 338, z);
    expect(east + 715 / degree / 2).toBeCloseTo(180, 5);
    expect(north + 338 / degree / 2).toBeCloseTo(85, 5);
  });
});

describe("pins", () => {
  it("are smaller with the whole world in view and full size from country level", () => {
    expect(pinSize(null)).toEqual(["interpolate", ["linear"], ["zoom"], 1.2, 0.75, 3.2, 1]);
  });
  it("the tapped one stands out at any zoom", () => {
    const s = pinSize("wish:a");
    expect(s[4]).toEqual(["case", ["==", ["get", "key"], "wish:a"], 1.125, 0.75]);
    expect(s[6]).toEqual(["case", ["==", ["get", "key"], "wish:a"], 1.5, 1]);
  });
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
