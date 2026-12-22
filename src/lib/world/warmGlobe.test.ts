// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HANDOVER_MS, WARM_AFTER_MS, leaveGlobe, putBackGlobe, takeGlobe, warmGlobe } from "./warmGlobe";
import { makeGlobe } from "./globeMap";
import type { WorldPin } from "./pins";

const PIN: WorldPin = { key: "wish:a", kind: "wish", name: "Bran Castle", lat: 45.5, lng: 25.4, wishId: "a" };

function lib() {
  const made: FakeMap[] = [];
  class FakeMap {
    on1: Record<string, () => unknown> = {}; data: unknown = null;
    remove = vi.fn(); resize = vi.fn(); stop = vi.fn(); jumpTo = vi.fn(); setFog = vi.fn(); addImage = vi.fn(); addLayer = vi.fn(); setLayerZoomRange = vi.fn();
    constructor(public opts: Record<string, unknown>) { made.push(this); }
    on(ev: string, f: () => unknown) { this.on1[ev] = f; }
    once(ev: string, f: () => unknown) { this.on1[ev] = f; }
    getStyle() { return { layers: [] }; }
    hasImage() { return false; }
    addSource() {}
    getSource() { return { setData: (d: unknown) => { this.data = d; } }; }
  }
  return { made, load: () => Promise.resolve({ default: { Map: FakeMap } }) };
}
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const opts = (load: () => Promise<unknown>) => ({ phone: true, load, token: "pk.x", pins: async () => [PIN] });
const settle = async () => { vi.advanceTimersByTime(WARM_AFTER_MS); await flush(); };
const boxOf = () => document.createElement("div");

describe("warmGlobe: the world map's globe, drawn while Journeys is open", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("Image", class { onload: (() => void) | null = null; set src(_: string) { this.onload?.(); } });
  });
  afterEach(() => { leaveGlobe(); vi.runAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

  it("the world map gets the very globe that was drawn, pins on it", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load)); await settle();
    expect(made).toHaveLength(1);
    expect(made[0].opts).toMatchObject({ projection: "globe", center: [-79, 30], fadeDuration: 0, preserveDrawingBuffer: true });
    await made[0].on1["style.load"](); await flush();
    expect(made[0].data).toMatchObject({ features: [{ properties: { key: "wish:a", icon: "pin-wish" } }] });
    made[0].on1.idle();
    expect(document.querySelector("[data-globe-warm]")!.getAttribute("data-globe-warm")).toBe("drawn");
    leaveGlobe();
    const box = boxOf();
    const g = takeGlobe(box, -79)!;
    expect(g.ready).toBe(true);
    expect(box.contains(g.el)).toBe(true);
    expect(g.el.style.left).not.toBe("-200vw");
    expect(made[0].jumpTo).not.toHaveBeenCalled();
    vi.advanceTimersByTime(HANDOVER_MS * 4);
    expect(made[0].remove).not.toHaveBeenCalled();
    expect(takeGlobe(box, -79)).toBeNull();
  });

  it("taken before its pins came: they are left to the world map", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load)); await settle();
    const g = takeGlobe(boxOf(), -79)!;
    expect(g.ready).toBe(false);
    await made[0].on1["style.load"](); await flush();
    expect(g.ready).toBe(true);
    expect(made[0].data).toBeNull();
  });

  it("faces home when home is somewhere else", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load)); await settle();
    takeGlobe(boxOf(), 12);
    expect(made[0].jumpTo).toHaveBeenCalledWith(expect.objectContaining({ center: [12, 30] }));
  });

  it("closing the world map gives it back, and Journeys keeps it without making another", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load)); await settle();
    await made[0].on1["style.load"](); await flush();
    const g = takeGlobe(boxOf(), -79)!;
    putBackGlobe(g, true);
    warmGlobe(-79, opts(load)); await settle();
    vi.advanceTimersByTime(HANDOVER_MS * 4);
    expect(made).toHaveLength(1);
    expect(made[0].remove).not.toHaveBeenCalled();
    expect(takeGlobe(boxOf(), -79)).toBe(g);
  });

  it("turned while it waits, it takes the new shape; once taken, it is left alone", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load)); await settle();
    const el = document.querySelector<HTMLElement>("[data-globe-warm]")!;
    vi.stubGlobal("innerWidth", 812); vi.stubGlobal("innerHeight", 375);
    window.dispatchEvent(new Event("resize"));
    expect([el.style.width, el.style.height]).toEqual(["812px", "375px"]);
    expect(made[0].resize).toHaveBeenCalledTimes(1);
    takeGlobe(boxOf(), -79);
    window.dispatchEvent(new Event("resize"));
    expect(made[0].resize).toHaveBeenCalledTimes(2); // the hand-over's own
    expect(el.style.width).toBe("100%");
  });

  it("nobody takes it: it goes", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load)); await settle();
    leaveGlobe();
    vi.advanceTimersByTime(HANDOVER_MS);
    expect(made[0].remove).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-globe-warm]")).toBeNull();
  });

  it("nothing for a screen left at once, without a token, or closed while the library loads", async () => {
    const { made, load } = lib();
    warmGlobe(-79, opts(load))();
    warmGlobe(-79, { ...opts(load), token: undefined });
    await settle();
    warmGlobe(-79, opts(load));
    vi.advanceTimersByTime(WARM_AFTER_MS);
    leaveGlobe();
    await flush();
    expect(made).toHaveLength(0);
  });

  it("an unfinished globe is thrown away on closing, and never touched after", async () => {
    const { made, load } = lib();
    const mod = (await load()).default as never;
    const g = makeGlobe(mod, boxOf(), -79, "pk.x", true);
    putBackGlobe(g, true);
    expect(made[0].remove).toHaveBeenCalledTimes(1);
    await made[0].on1["style.load"](); await flush();
    expect(made[0].addLayer).not.toHaveBeenCalled();
  });
});
