// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WARM_AFTER_MS, WARM_HANDOVER_MS, leaveWarm, putBackWarm, takeWarm, warmJourney } from "./warmJourney";

const PTS: [number, number][] = [[10.39, 43.68], [11.26, 43.78], [10.5, 43.84]];

function lib() {
  const made: { opts: Record<string, unknown>; fit: unknown[]; remove: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn>; on: Record<string, () => void> }[] = [];
  class Map {
    m: (typeof made)[number];
    remove; resize;
    constructor(opts: Record<string, unknown>) { this.remove = vi.fn(); this.resize = vi.fn(); this.m = { opts, fit: [], remove: this.remove, resize: this.resize, on: {} }; made.push(this.m); }
    fitBounds(...a: unknown[]) { this.m.fit = a; }
    on(ev: string, f: () => void) { this.m.on[ev] = f; }
    once(ev: string, f: () => void) { this.m.on[ev] = f; }
  }
  class LngLatBounds { extend() { return this; } }
  return { made, load: () => Promise.resolve({ default: { Map, LngLatBounds } }) };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const settle = async () => { vi.advanceTimersByTime(WARM_AFTER_MS); await flush(); };

describe("warmJourney: the journey map, drawn while a day is open", () => {
  beforeEach(() => { vi.useFakeTimers(); Object.defineProperty(window, "innerWidth", { value: 375, configurable: true }); });
  afterEach(() => { leaveWarm(); vi.runAllTimers(); vi.useRealTimers(); document.body.innerHTML = ""; });

  it("the journey map screen gets the very map that was drawn, on its own screen", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" });
    vi.advanceTimersByTime(WARM_AFTER_MS - 1); await flush();
    expect(made).toHaveLength(0);
    vi.advanceTimersByTime(1); await flush();
    expect(made).toHaveLength(1);
    expect(made[0].opts).toMatchObject({ style: "mapbox://styles/mapbox/streets-v12", projection: "mercator", preserveDrawingBuffer: true });
    expect(made[0].fit[1]).toEqual({ padding: 80, maxZoom: 15, animate: false });
    expect(document.querySelector<HTMLElement>("[data-map-warm]")!.style.left).toBe("-200vw");
    made[0].on.load(); made[0].on.idle();
    leaveWarm();
    const box = document.createElement("div");
    const got = takeWarm("t1", box)!;
    expect(got).toMatchObject({ loaded: true, drawn: true });
    expect(box.contains(got.el)).toBe(true);
    expect(got.el.style.left).not.toBe("-200vw");
    vi.advanceTimersByTime(WARM_HANDOVER_MS * 4);
    expect(made[0].remove).not.toHaveBeenCalled();
    expect(takeWarm("t1", box)).toBeNull();
  });

  it("one map while the day is open, however often the trip changes", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" }); await settle();
    warmJourney("t1", PTS, { load, token: "pk.x" }); await settle();
    expect(made).toHaveLength(1);
  });

  it("left for another screen, or another trip's map: it goes", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" }); await settle();
    expect(takeWarm("t2", document.createElement("div"))).toBeNull();
    leaveWarm();
    vi.advanceTimersByTime(WARM_HANDOVER_MS);
    expect(made[0].remove).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-map-warm]")).toBeNull();
  });

  it("put back unused, it can be taken again, or goes", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" }); await settle();
    const box = document.createElement("div");
    putBackWarm(takeWarm("t1", box)!);
    expect(box.children).toHaveLength(0);
    putBackWarm(takeWarm("t1", box)!);
    vi.advanceTimersByTime(WARM_HANDOVER_MS);
    expect(made[0].remove).toHaveBeenCalledTimes(1);
  });

  it("nothing for a day left at once, without a token, with one place, or on a wide screen", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" })();
    warmJourney("t2", PTS, { load, token: undefined });
    warmJourney("t3", PTS.slice(0, 1), { load, token: "pk.x" });
    Object.defineProperty(window, "innerWidth", { value: 1280, configurable: true });
    warmJourney("t4", PTS, { load, token: "pk.x" });
    await settle();
    expect(made).toHaveLength(0);
  });
});
