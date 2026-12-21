// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FADE_MS, HOLD_MAX_MS, PARK_MS, holdPicture, parkMap, pinsWaitForIcons, revealMap, takeParked, type KeptMap } from "./keptMap";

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
      areTilesLoaded: () => k.loaded, on: (_: string, f: () => void) => on.add(f), off: (_: string, f: () => void) => on.delete(f),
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
