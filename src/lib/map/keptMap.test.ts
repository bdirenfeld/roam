// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FADE_MS, HOLD_MAX_MS, NEW_MAP_MAX_MS, OPEN_MAX_MS, PARK_MS, PARK_UNDER_MAP_MS, keepParked, coverDayBox, coverWithDayMap, holdPicture, leaveBigMap, openDayMap, parkMap, pinsWaitForIcons, revealMap, takeParked, type KeptMap } from "./keptMap";

function fake(): KeptMap & { fire: () => void; loaded: boolean } {
  const on = new Set<() => void>();
  const el = document.createElement("div");
  document.body.appendChild(el);
  const pin = document.createElement("i");
  const k = {
    el, mb: {}, loaded: false, fire: () => Array.from(on).forEach((f) => f()),
    markers: [{ remove: vi.fn(), getElement: () => pin }],
    map: {
      remove: vi.fn(), triggerRepaint: vi.fn(), getCanvas: () => document.createElement("canvas"),
      areTilesLoaded: () => k.loaded, isStyleLoaded: () => k.loaded, on: (_: string, f: () => void) => on.add(f), off: (_: string, f: () => void) => on.delete(f),
    },
  };
  return k;
}
const still = (k: KeptMap) => k.el.querySelectorAll<HTMLElement>("[data-map-still]");

describe("keptMap", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); });
  afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

  it("the next day takes the same map; nobody taking it throws it away", () => {
    const k = fake();
    parkMap(k);
    expect(takeParked()).toBe(k);
    expect(takeParked()).toBeNull();
    vi.advanceTimersByTime(PARK_MS * 2);
    expect(k.map.remove).not.toHaveBeenCalled();
    parkMap(k);
    vi.advanceTimersByTime(PARK_MS);
    expect(k.map.remove).toHaveBeenCalledTimes(1);
    expect(takeParked()).toBeNull();
  });

  it("while the journey map is open the day’s map waits, and goes once that map closes and nobody takes it", () => {
    const k = fake();
    parkMap(k);
    keepParked(PARK_UNDER_MAP_MS);
    vi.advanceTimersByTime(PARK_MS * 20);
    expect(k.map.remove).not.toHaveBeenCalled();
    keepParked(PARK_MS);
    vi.advanceTimersByTime(PARK_MS);
    expect(k.map.remove).toHaveBeenCalledTimes(1);
    expect(takeParked()).toBeNull();
  });

  it("back from the journey map, the day takes its own map, still whole", () => {
    const k = fake();
    parkMap(k);
    keepParked(PARK_UNDER_MAP_MS);
    vi.advanceTimersByTime(60_000);
    keepParked(PARK_MS);
    expect(takeParked()).toBe(k);
    vi.advanceTimersByTime(PARK_UNDER_MAP_MS);
    expect(k.map.remove).not.toHaveBeenCalled();
  });

  it("the old picture, pins included, stays until the new place has drawn, then fades", () => {
    const k = fake();
    holdPicture(k); revealMap(k);
    expect(still(k)).toHaveLength(1);
    expect(still(k)[0].querySelector("i")).toBeTruthy();
    k.fire();
    expect(still(k)[0].style.opacity).toBe("");
    k.loaded = true; k.fire();
    expect(still(k)[0].style.opacity).toBe("0");
    vi.advanceTimersByTime(FADE_MS + 50);
    expect(still(k)).toHaveLength(0);
  });

  it("no signal: the old picture never outstays its limit", () => {
    const k = fake();
    holdPicture(k); revealMap(k);
    vi.advanceTimersByTime(HOLD_MAX_MS);
    expect(still(k)[0].style.opacity).toBe("0");
  });

  it("two quick taps keep one still, and the first tap's clock does not lift it", () => {
    const k = fake();
    holdPicture(k); revealMap(k);
    vi.advanceTimersByTime(HOLD_MAX_MS - 100);
    holdPicture(k); revealMap(k);
    expect(still(k)).toHaveLength(1);
    vi.advanceTimersByTime(200);
    expect(still(k)[0].style.opacity).toBe("");
  });
});

describe("pinsWaitForIcons", () => {
  const fonts = (v: unknown) => Object.defineProperty(document, "fonts", { configurable: true, value: v });
  afterEach(() => fonts(undefined));

  it("hides the pins only while the icon font is on its way, and shows them even if it fails", async () => {
    const el = document.createElement("div");
    fonts({ check: () => true, load: vi.fn() });
    pinsWaitForIcons(el);
    expect(el.hasAttribute("data-pins-wait")).toBe(false);
    for (const load of [() => Promise.resolve([]), () => Promise.reject(new Error("x"))]) {
      fonts({ check: () => false, load });
      pinsWaitForIcons(el);
      expect(el.hasAttribute("data-pins-wait")).toBe(true);
      await Promise.resolve(); await Promise.resolve();
      expect(el.hasAttribute("data-pins-wait")).toBe(false);
    }
  });
});

describe("between the day's map and the journey map", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null); });
  afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

  const sized = (el: HTMLElement, left: number, top: number, width: number, height: number) => { el.getBoundingClientRect = () => ({ left, top, width, height }) as DOMRect; };

  it("day to journey map: the screen is the day's map, soft, until the journey map has drawn, then they swap", () => {
    const day = fake(); sized(day.el, 16, 122, 358, 192); day.framed = true;
    parkMap(day);
    const area = document.createElement("div"), box = document.createElement("div"); area.appendChild(box);
    const watch = coverWithDayMap(box)!;
    const pic = area.querySelector<HTMLElement>("[data-map-still]")!;
    // The whole screen, soft; no sharp little map in its old place, no pins ("this rectangle").
    expect(pic.style.cssText).toContain("inset: 0");
    expect(pic.children).toHaveLength(1);
    expect((pic.firstElementChild as HTMLElement).style.filter).toContain("blur");
    expect(area.querySelectorAll("i")).toHaveLength(0);
    expect(box.style.opacity).toBe("0");
    const next = fake(); watch(next.map); next.fire();
    expect(box.style.opacity).toBe("0"); // not drawn yet
    next.loaded = true; next.fire();
    expect([box.style.opacity, pic.style.opacity]).toEqual(["1", "0"]);
    vi.advanceTimersByTime(FADE_MS + 50);
    expect(area.querySelector("[data-map-still]")).toBeNull();
    expect(box.style.opacity).toBe("");
  });

  it("day to journey map: a map not drawn yet is never shown bare inside two seconds, and the cover does go", () => {
    expect(OPEN_MAX_MS).toBeGreaterThanOrEqual(2000);
    const day = fake(); sized(day.el, 16, 122, 358, 192); day.framed = true;
    parkMap(day);
    const area = document.createElement("div"), box = document.createElement("div"); area.appendChild(box);
    const watch = coverWithDayMap(box)!;
    const slow = fake(); watch(slow.map); slow.fire();
    vi.advanceTimersByTime(OPEN_MAX_MS - 1);
    expect(box.style.opacity).toBe("0");
    vi.advanceTimersByTime(1);
    expect(box.style.opacity).toBe("1");
  });

  it("the journey map opened from anywhere else has nothing over it", () => {
    const box = document.createElement("div"); document.createElement("div").appendChild(box);
    expect(coverWithDayMap(box)).toBeNull();
    expect(box.style.opacity).toBe("");
  });

  it("back to the day: its box is a soft window on the journey map, no pins, until the day's has drawn", () => {
    const j = fake(); sized(j.el, 0, 0, 390, 844);
    leaveBigMap(j);
    const box = document.createElement("div"); sized(box, 16, 122, 358, 192);
    const cover = coverDayBox(box)!;
    const pic = box.querySelector<HTMLElement>("[data-map-still]")!;
    expect([pic.style.left, pic.style.top, pic.style.width, pic.style.height]).toEqual(["-16px", "-122px", "390px", "844px"]);
    expect(pic.style.filter).toContain("blur");
    expect(pic.querySelectorAll("i")).toHaveLength(0);
    const day = fake(); openDayMap(day, cover); day.fire();
    expect(day.el.style.opacity).toBe("0");
    day.loaded = true; day.fire();
    expect([day.el.style.opacity, cover.style.opacity]).toEqual(["1", "0"]);
    vi.advanceTimersByTime(FADE_MS + 50);
    expect(box.children).toHaveLength(0);
  });

  it("from the main screen the first map fades in, and never waits past the limit", () => {
    expect(coverDayBox(document.createElement("div"))).toBeNull();
    const day = fake(); openDayMap(day, null);
    vi.advanceTimersByTime(NEW_MAP_MAX_MS - 1);
    expect(day.el.style.opacity).toBe("0");
    vi.advanceTimersByTime(1);
    expect(day.el.style.opacity).toBe("1");
    const j = fake(); sized(j.el, 0, 0, 390, 844); leaveBigMap(j);
    const box = document.createElement("div"); sized(box, 16, 122, 358, 192);
    const slow = fake(); const cover = coverDayBox(box); openDayMap(slow, cover);
    vi.advanceTimersByTime(NEW_MAP_MAX_MS);
    expect(slow.el.style.opacity).toBe("1");
  });

  it("a journey map picture nobody takes is dropped", () => {
    const j = fake(); sized(j.el, 0, 0, 390, 844); leaveBigMap(j);
    vi.advanceTimersByTime(PARK_MS);
    expect(coverDayBox(document.createElement("div"))).toBeNull();
  });
});
