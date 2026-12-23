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
  const on: Record<string, ((e?: unknown) => void)[]> = {}, log: string[] = [];
  const add = (ev: string, f: (e?: unknown) => void) => { (on[ev] ??= []).push(f); };
  const toggle = { enable: () => {}, disable: () => {}, enableRotation: () => {}, disableRotation: () => {} };
  class FakeMap {
    zoom = 0; dragPan = toggle; dragRotate = toggle; touchZoomRotate = toggle; touchPitch = toggle;
    constructor(o: { zoom: number }) { this.zoom = o.zoom; }
    on = add; once = add; stop = vi.fn(); getZoom() { return this.zoom; } getCenter() { return { lng: 0, lat: 0 }; }
    getBearing() { return 0; } getPitch() { return 0; } isMoving() { return false; }
    setMaxBounds(b: unknown) { log.push(b ? "held" : "free"); }
    easeTo() { log.push("move"); this.zoom = 3.4; }
  }
  const el = document.createElement("div");
  Object.defineProperties(el, { clientWidth: { value: 715 }, clientHeight: { value: 338 } });
  const globe = makeGlobe({ Map: FakeMap } as never, el, -79, "pk.x", true);
  log.length = 0;
  return { globe, log, fire: (ev: string, fingers = 0) => (on[ev] ?? []).forEach((f) => f({ originalEvent: { touches: { length: fingers } } })) };
}

// 22 Dec 2026: on a slow phone the wall map's edges stopped it before it reached Buenos Aires,
// and the card slid off the bottom of the screen.
describe("a move to a place on the wall map", () => {
  it("lifts the edges for the whole move, and sets them again before the card is placed", () => {
    const { globe, log, fire } = sideways();
    globe.fly({ center: [-58, -34], zoom: 3.4 }, () => log.push("there"));
    fire("zoom"); fire("zoom");
    expect(log).toEqual(["free", "move"]);
    fire("moveend");
    expect(log).toEqual(["free", "move", "held", "there"]);
    fire("zoom");
    expect(log.at(-1)).toBe("held");
  });
});

// 23 Dec 2026: "it works to a certain degree but stops before you can see the entire map".
describe("two fingers on the wall map", () => {
  it("no edges from the second finger down until both lift", async () => {
    const { log, fire } = sideways();
    fire("touchstart", 1); fire("zoom");
    expect(log).toEqual(["held"]);
    fire("touchstart", 2); fire("zoom"); fire("zoom"); fire("moveend");
    expect(log).toEqual(["held", "free"]);
    fire("touchend", 1); fire("touchend", 0);
    await new Promise((res) => setTimeout(res, 5));
    expect(log.at(-1)).toBe("held");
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
      on = add; once = () => {}; stop = () => {}; setMaxBounds = () => {}; setMinZoom = () => {}; setProjection = () => {};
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
