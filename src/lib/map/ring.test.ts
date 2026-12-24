// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { ringAt, RING_MS } from "./ring";

describe("the ring round a place just saved", () => {
  it("lands where the place is, in its colour, and goes", () => {
    vi.useFakeTimers();
    const remove = vi.fn(); let el: HTMLElement | null = null, at: unknown;
    class Marker { constructor(o: { element: HTMLElement }) { el = o.element; } setLngLat(p: unknown) { at = p; return this; } addTo() { return this; } remove = remove; }
    ringAt({ Marker }, {}, 10.5, 43.8, "#0D9488");
    expect(at).toEqual([10.5, 43.8]);
    expect(el!.dataset.pulse).toBe("1");
    expect(el!.children).toHaveLength(2);
    expect((el!.children[0] as HTMLElement).style.border).toMatch(/4px solid/);
    vi.advanceTimersByTime(RING_MS);
    expect(remove).toHaveBeenCalled();
    vi.useRealTimers();
  });
  it("no map yet: nothing, and no fuss", () => { expect(() => ringAt(null, null, 0, 0, "#000")).not.toThrow(); });
});
