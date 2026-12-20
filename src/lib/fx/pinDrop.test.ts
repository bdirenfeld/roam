import { describe, it, expect, vi } from "vitest";
import { staggerMs, startPoint, dropKeyframes, setMapProjector, clearMapProjector, projectOnMap, dropPins } from "./pinDrop";

const slot = { left: 100, top: 400, width: 200, height: 60 };
const view = { width: 375, height: 812 };

describe("the pin drop (20 Dec 2026)", () => {
  it("a few pins one by one, many quicker: the whole drop about a second", () => {
    expect(staggerMs(1)).toBe(0);
    expect(staggerMs(3)).toBe(140);
    expect(staggerMs(30)).toBe(40);
    expect(staggerMs(12) * 11).toBeLessThanOrEqual(1200);
  });

  it("a pin starts on its map spot when the map shows it, else above its slot", () => {
    expect(startPoint({ x: 50, y: 120 }, slot, view)).toEqual({ x: 50, y: 120 });
    expect(startPoint(null, slot, view)).toEqual({ x: 200, y: 240 });
    expect(startPoint({ x: 900, y: 120 }, slot, view)).toEqual({ x: 200, y: 240 });
  });

  it("flies as a round pin in the card's colour and lands exactly on the card", () => {
    const k = dropKeyframes({ x: 50, y: 120 }, slot, "#0D9488", "12px", "rgb(255, 255, 255)");
    expect(k[0]).toMatchObject({ borderRadius: "50%", background: "#0D9488", width: "14px" });
    expect(k[k.length - 1]).toMatchObject({ left: "100px", top: "400px", width: "200px", height: "60px", borderRadius: "12px", background: "rgb(255, 255, 255)" });
    // It arcs up, above both ends.
    expect(parseFloat(String(k[1].top))).toBeLessThan(120);
  });

  it("the last map shown says where places are; its unmount clears only itself", () => {
    const a = {}, b = {};
    setMapProjector(a, () => ({ x: 1, y: 1 }));
    setMapProjector(b, () => ({ x: 2, y: 2 }));
    clearMapProjector(a);
    expect(projectOnMap(10, 20)).toEqual({ x: 2, y: 2 });
    clearMapProjector(b);
    expect(projectOnMap(10, 20)).toBeNull();
    expect(projectOnMap(null, 20)).toBeNull();
  });

  it("with no player on screen it never holds the ending back", async () => {
    const t = Date.now();
    await dropPins([{ id: "c1", lat: 1, lng: 2, color: "#000" }]);
    expect(Date.now() - t).toBeLessThan(100);
  });
});

describe("pause before the ending (20 Dec 2026)", () => {
  it("waits END_PAUSE_MS, at least a second, before resolving", async () => {
    const { pauseBeforeEnd, END_PAUSE_MS } = await import("./pinDrop");
    expect(END_PAUSE_MS).toBeGreaterThanOrEqual(1000);
    vi.useFakeTimers();
    let done = false;
    void pauseBeforeEnd().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(END_PAUSE_MS - 50);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(done).toBe(true);
    vi.useRealTimers();
  });
});
