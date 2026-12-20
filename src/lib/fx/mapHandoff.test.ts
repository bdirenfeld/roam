// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  boxAt, easeOut, beginHandoff, finishHandoff, handedOff, pendingHandoff,
  startToJourney, landOnJourney, startToDay, landOnDay, GROW_MS, SHRINK_MS, FADE_MS, GIVE_UP_MS,
  type HandoffMap,
} from "./mapHandoff";

/** The day map grows into the journey map and back (Brennan, 20 Dec 2026). */

function fakeMap(zoom = 14) {
  const ends: (() => void)[] = [];
  const m = {
    resize: vi.fn(), remove: vi.fn(), getZoom: () => zoom,
    easeTo: vi.fn(() => { const e = ends.splice(0); e.forEach((f) => f()); }),
    once: vi.fn((ev: string, fn: () => void) => { if (ev === "moveend") ends.push(fn); }),
  };
  return m as typeof m & HandoffMap;
}
const card = { x: 16, y: 143, w: 343, h: 192, r: 16 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
});
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

describe("the box in between", () => {
  it("starts on the card, ends on the screen, and lands softly", () => {
    const screen = { x: 0, y: 0, w: 375, h: 812, r: 0 };
    expect(boxAt(card, screen, 0)).toEqual(card);
    expect(boxAt(card, screen, 1)).toEqual(screen);
    expect(easeOut(0.5)).toBeGreaterThan(0.5); // fast start
    expect(easeOut(0.9) - easeOut(0.8)).toBeLessThan(easeOut(0.2) - easeOut(0.1)); // soft landing
  });
});

describe("lifting a live map", () => {
  it("moves the map into a layer on the page, owns it, and frees it once", () => {
    const map = fakeMap();
    const page = document.createElement("section");
    const el = document.createElement("div");
    page.appendChild(el); document.body.appendChild(page);
    const h = beginHandoff("toJourney", map, el, card);
    expect(el.parentElement?.getAttribute("data-map-handoff")).toBe("toJourney");
    expect(handedOff(map)).toBe(true);
    expect(pendingHandoff("toJourney")).toBe(h);
    expect(pendingHandoff("toDay")).toBeNull();
    // The page going away must not take the map with it.
    page.remove();
    expect(document.body.contains(el)).toBe(true);
    finishHandoff(h, 0);
    finishHandoff(h, 0);
    expect(map.remove).toHaveBeenCalledTimes(1);
    expect(handedOff(map)).toBe(false);
    expect(document.querySelector("[data-map-handoff]")).toBeNull();
  });

  it("lets go by itself if the other screen never answers", () => {
    const map = fakeMap();
    beginHandoff("toDay", map, document.createElement("div"), card);
    vi.advanceTimersByTime(GIVE_UP_MS + FADE_MS + 10);
    expect(map.remove).toHaveBeenCalled();
    expect(document.querySelector("[data-map-handoff]")).toBeNull();
  });
});

describe("day to journey", () => {
  it("grows from the card to the whole screen while pulling back, then lands on the journey's framing and fades", async () => {
    const map = fakeMap(14);
    const h = startToJourney(map, document.createElement("div"), card);
    const layer = document.querySelector<HTMLElement>("[data-map-handoff]")!;
    expect(layer.style.width).toBe("343px");
    expect(map.easeTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 11.5 }));
    await vi.advanceTimersByTimeAsync(GROW_MS + 50);
    expect([layer.style.left, layer.style.top, layer.style.width, layer.style.height]).toEqual(["0px", "0px", "375px", "812px"]);
    expect(map.resize).toHaveBeenCalled();
    const landed = landOnJourney(h, { center: [11.2, 43.4], zoom: 7.3 });
    await vi.advanceTimersByTimeAsync(10);
    await landed;
    expect(map.easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ center: [11.2, 43.4], zoom: 7.3 }));
    expect(layer.style.opacity).toBe("0");
    await vi.advanceTimersByTimeAsync(FADE_MS + 10);
    expect(map.remove).toHaveBeenCalled();
  });
});

describe("journey to day", () => {
  it("starts full screen and shrinks onto the day's card at the day's framing", async () => {
    const map = fakeMap(7);
    const h = startToDay(map, document.createElement("div"));
    const layer = document.querySelector<HTMLElement>("[data-map-handoff]")!;
    expect(layer.style.width).toBe("375px");
    const landed = landOnDay(h, card, { center: [12.48, 41.9], zoom: 14 });
    await vi.advanceTimersByTimeAsync(SHRINK_MS + 50);
    await landed;
    expect([layer.style.left, layer.style.top, layer.style.width, layer.style.height, layer.style.borderRadius]).toEqual(["16px", "143px", "343px", "192px", "16px"]);
    expect(map.easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 14 }));
  });
});

describe("both maps take part", () => {
  const src = (p: string) => readFileSync(join(process.cwd(), "src/components", p), "utf8");
  it("the day map lifts on its disc, lands the way back, and never removes a lifted map", () => {
    const s = src("day/DayMap.tsx");
    expect(s).toContain("startToJourney(");
    expect(s).toContain('pendingHandoff("toDay")');
    expect(s).toMatch(/if \(!handedOff\(mapInstanceRef\.current\)\)[^\n]*remove\(\)/);
  });
  it("the journey map lands an arrival, lifts on Back, and never removes a lifted map or its pins", () => {
    const s = src("map/FullMapClient.tsx");
    expect(s).toContain('pendingHandoff("toJourney")');
    expect(s).toContain("startToDay(");
    expect(s).toMatch(/if \(!handedOff\(mapInstRef\.current\)\) mapInstRef\.current\.remove\(\)/);
    expect(s).toMatch(/if \(!handedOff\(mapInstRef\.current\)\) MARKERS\.forEach/);
  });
});
