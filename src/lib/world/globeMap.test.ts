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

// 22 Dec 2026: on a slow phone the wall map's edges stopped it before it reached Buenos Aires,
// and the card slid off the bottom of the screen.
describe("a move to a place on the wall map", () => {
  function sideways() {
    const on: Record<string, (() => void)[]> = {}, log: string[] = [];
    const add = (ev: string, f: () => void) => { (on[ev] ??= []).push(f); };
    const toggle = { enable: () => {}, disable: () => {}, enableRotation: () => {}, disableRotation: () => {} };
    class FakeMap {
      zoom = 0; dragPan = toggle; dragRotate = toggle; touchZoomRotate = toggle; touchPitch = toggle;
      constructor(o: { zoom: number }) { this.zoom = o.zoom; }
      on = add; once = add; stop = vi.fn(); getZoom() { return this.zoom; } getCenter() { return { lng: 0, lat: 0 }; }
      setMaxBounds(b: unknown) { log.push(b ? "held" : "free"); }
      easeTo() { log.push("move"); this.zoom = 3.4; }
    }
    const el = document.createElement("div");
    Object.defineProperties(el, { clientWidth: { value: 715 }, clientHeight: { value: 338 } });
    const globe = makeGlobe({ Map: FakeMap } as never, el, -79, "pk.x", true);
    log.length = 0;
    return { globe, log, fire: (ev: string) => (on[ev] ?? []).forEach((f) => f()) };
  }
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
