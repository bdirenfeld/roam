// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WARM_AFTER_MS, WARM_MAX_MS, forgetWarmed, warmJourney } from "./warmJourney";

const PTS: [number, number][] = [[10.39, 43.68], [11.26, 43.78], [10.5, 43.84]];

function lib() {
  const made: { opts: Record<string, unknown>; fit: unknown[]; remove: ReturnType<typeof vi.fn>; idle?: () => void }[] = [];
  class Map {
    m: (typeof made)[number];
    constructor(opts: Record<string, unknown>) { this.m = { opts, fit: [], remove: vi.fn() }; made.push(this.m); }
    fitBounds(...a: unknown[]) { this.m.fit = a; }
    once(ev: string, f: () => void) { if (ev === "idle") this.m.idle = f; }
    remove() { this.m.remove(); }
  }
  class LngLatBounds { pts: unknown[]; constructor(a: unknown) { this.pts = [a]; } extend(c: unknown) { this.pts.push(c); return this; } }
  return { made, load: () => Promise.resolve({ default: { Map, LngLatBounds } }) };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

describe("warmJourney: the journey map's tiles, loaded while a day is open", () => {
  beforeEach(() => { vi.useFakeTimers(); forgetWarmed(); });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

  it("after the day settles, an unseen map frames the journey as the journey map does, then goes once loaded", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" });
    vi.advanceTimersByTime(WARM_AFTER_MS - 1);
    await flush();
    expect(made).toHaveLength(0);
    vi.advanceTimersByTime(1);
    await flush();
    expect(made).toHaveLength(1);
    expect(made[0].opts.style).toBe("mapbox://styles/mapbox/streets-v12");
    expect(made[0].fit[1]).toEqual({ padding: 80, maxZoom: 15, animate: false });
    const box = document.querySelector<HTMLElement>("[data-map-warm]")!;
    expect(box.style.left).toBe("-200vw");
    made[0].idle!();
    expect(made[0].remove).toHaveBeenCalled();
    expect(document.querySelector("[data-map-warm]")).toBeNull();
  });

  it("once per trip, and never past its cap", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" });
    vi.advanceTimersByTime(WARM_AFTER_MS); await flush();
    warmJourney("t1", PTS, { load, token: "pk.x" });
    vi.advanceTimersByTime(WARM_AFTER_MS); await flush();
    expect(made).toHaveLength(1);
    vi.advanceTimersByTime(WARM_MAX_MS);
    expect(made[0].remove).toHaveBeenCalledTimes(1);
  });

  it("nothing for a day left at once, without a token, or with under two places", async () => {
    const { made, load } = lib();
    warmJourney("t1", PTS, { load, token: "pk.x" })();
    warmJourney("t2", PTS, { load, token: undefined });
    warmJourney("t3", PTS.slice(0, 1), { load, token: "pk.x" });
    vi.advanceTimersByTime(WARM_AFTER_MS * 2); await flush();
    expect(made).toHaveLength(0);
  });
});
