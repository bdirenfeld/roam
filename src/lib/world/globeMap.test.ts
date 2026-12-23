// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { COLOR, ICON, KINDS, makeGlobe } from "./globeMap";

describe("the world map's globe", () => {
  it("every kind has its colour and icon", () => {
    for (const k of KINDS) { expect(COLOR[k]).toMatch(/^#/); expect(ICON[k]).toContain("<path"); }
    expect(new Set(KINDS.map((k) => COLOR[k])).size).toBe(3);
  });
  // One maker, so the globe drawn ahead is the globe the screen would have made.
  it("the world map makes no globe of its own", () => {
    const src = readFileSync(join(process.cwd(), "src/components/world/WorldMap.tsx"), "utf8");
    expect(src).toContain("makeGlobe(");
    expect(src).not.toMatch(/new \w+\.Map\(/);
  });
});

function sideways() {
  const on: Record<string, (() => void)[]> = {};
  const add = (ev: string, f: () => void) => { (on[ev] ??= []).push(f); };
  const toggle = { enable: () => {}, disable: () => {}, enableRotation: () => {}, disableRotation: () => {} };
  const at = { zoom: 0 }, transform = { center: { lng: 0, lat: 0 } };
  class LngLat { constructor(public lng: number, public lat: number) {} }
  class FakeMap {
    transform = transform; dragPan = toggle; dragRotate = toggle; touchZoomRotate = toggle; touchPitch = toggle;
    constructor(o: { zoom: number }) { at.zoom = o.zoom; }
    on = add; once = add; stop = vi.fn(); easeTo = vi.fn(); triggerRepaint = () => {};
    getZoom() { return at.zoom; } getCenter() { return transform.center; } getBearing() { return 0; } getPitch() { return 0; }
  }
  const el = document.createElement("div");
  Object.defineProperties(el, { clientWidth: { value: 715 }, clientHeight: { value: 338 } });
  const globe = makeGlobe({ Map: FakeMap, LngLat } as never, el, -79, "pk.x", true);
  const fire = (ev: string) => (on[ev] ?? []).forEach((f) => f());
  /** One frame of a finger's move: the map is put somewhere, then says it moved. */
  const frame = (zoomPastWhole: number, lng: number, lat: number) => { at.zoom = whole + zoomPastWhole; transform.center = { lng, lat }; fire("move"); return transform.center; };
  const whole = at.zoom;
  return { globe, fire, frame };
}

// 22 Dec 2026: "you shouldn't be able to move the map when it's fully zoomed out". 23 Dec: pinching out
// left "all this space at the top". Its edges hold on every frame, whatever the fingers are doing.
describe("the wall map never leaves the screen", () => {
  it("whole: any move is put straight back", () => {
    const { frame } = sideways();
    expect(frame(0, 40, 60)).toMatchObject({ lng: 0, lat: 0 });
  });
  it.each([0.1, 0.5, 1, 2, 4])("%f past whole: no edge of the map comes inside the screen", (past) => {
    const { frame } = sideways();
    for (const [lng, lat] of [[170, 84], [-170, -84], [0, 84], [170, 0]]) {
      const c = frame(past, lng, lat), degree = (715 / 360) * Math.pow(2, past);
      expect((85 - Math.abs(c.lat)) * degree).toBeGreaterThanOrEqual(338 / 2 - 0.5);
      expect((180 - Math.abs(c.lng)) * degree).toBeGreaterThanOrEqual(715 / 2 - 0.5);
    }
  });
  it("somewhere inside its edges is left where it is", () => {
    expect(sideways().frame(2, 11, 43)).toEqual({ lng: 11, lat: 43 });
  });
  it("a move of our own is let past, and held again before the card is placed (Buenos Aires, 22 Dec)", () => {
    const { globe, fire, frame } = sideways();
    let there: unknown = null;
    globe.fly({ center: [-58, -34], zoom: 3.4 }, () => { there = { ...globe.map.getCenter() }; });
    expect(frame(0.2, -58, -80)).toMatchObject({ lat: -80 });
    fire("moveend");
    expect((there as { lat: number }).lat).toBeGreaterThan(-80);
  });
  it("Mapbox's own bounds are not used: they stop a pinch short of the whole world", () => {
    expect(readFileSync(join(process.cwd(), "src/lib/world/globeMap.ts"), "utf8")).not.toMatch(/setMaxBounds\(/);
  });
});

// 23 Dec 2026: pinched or twisted a little first, the globe kept its angle when the phone was turned.
describe("turning the phone", () => {
  function upright() {
    const on: Record<string, (() => void)[]> = {}, box = { w: 375, h: 745 };
    const add = (ev: string, f: () => void) => { (on[ev] ??= []).push(f); };
    const toggle = { enable: () => {}, disable: () => {}, enableRotation: () => {}, disableRotation: () => {} };
    const at = { zoom: 0, bearing: 0, pitch: 0, center: [0, 0] as [number, number] };
    class FakeMap {
      dragPan = toggle; dragRotate = toggle; touchZoomRotate = toggle; touchPitch = toggle;
      constructor(o: { zoom: number; center: [number, number] }) { at.zoom = o.zoom; at.center = o.center; }
      on = add; once = () => {}; stop = () => {}; setMinZoom = () => {}; setProjection = () => {};
      getZoom() { return at.zoom; } getBearing() { return at.bearing; } getPitch() { return at.pitch; } getCenter() { return { lng: at.center[0], lat: at.center[1] }; }
      jumpTo(o: Partial<typeof at>) { Object.assign(at, o); }
    }
    const el = document.createElement("div");
    Object.defineProperties(el, { clientWidth: { get: () => box.w }, clientHeight: { get: () => box.h } });
    makeGlobe({ Map: FakeMap } as never, el, -79, "pk.x", true);
    const fire = (ev: string) => (on[ev] ?? []).forEach((f) => f());
    return { at, fire, turn: () => { [box.w, box.h] = [715, 338]; fire("resize"); } };
  }
  it.each([[-0.33], [0], [0.07]])("a globe nudged by %f and twisted opens out straight, the whole world in view", (nudge) => {
    const { at, turn } = upright();
    at.zoom += nudge; at.bearing = -24; at.center = [-76, 32];
    turn();
    expect(at).toMatchObject({ bearing: 0, pitch: 0, center: [0, 0] });
    expect(at.zoom).toBeCloseTo(0.48, 1);
  });
  it("zoomed in on somewhere, it keeps the place but not the twist", () => {
    const { at, turn } = upright();
    at.zoom += 1.5; at.bearing = -24; at.center = [-76, 32];
    const zoom = at.zoom;
    turn();
    expect(at).toMatchObject({ bearing: 0, center: [-76, 32], zoom });
  });
  it("a twist that lands after the turn is taken out again", () => {
    const { at, turn, fire } = upright();
    turn();
    at.bearing = 9;
    fire("moveend");
    expect(at.bearing).toBe(0);
  });
});
