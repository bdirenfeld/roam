import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ringKeyframes, ringTimings, RING_STYLE, RING_TOTAL_MS, RING_MS, RING_GAP_MS } from "./saveRing";

describe("a wishlist save rings the foot of its pin (20 Dec 2026)", () => {
  it("each ripple grows from a dot to full size and fades to nothing", () => {
    const k = ringKeyframes();
    expect(k[0]).toMatchObject({ transform: "scale(.15)", opacity: 1 });
    expect(k[k.length - 1]).toMatchObject({ transform: "scale(1)", opacity: 0 });
  });

  it("two ripples, once each — the toned-down version he approved, not four", () => {
    const t = ringTimings();
    expect(t).toHaveLength(2);
    expect(t.every((x) => x.iterations === 1)).toBe(true);
    expect(t[1].delay - t[0].delay).toBe(RING_GAP_MS);
    expect(RING_TOTAL_MS).toBe(RING_MS + RING_GAP_MS);
    expect(RING_TOTAL_MS).toBeLessThanOrEqual(1600);
  });

  it("is the approved size: 64 wide, a flat ellipse", () => {
    expect(RING_STYLE).toContain("width:64px");
    expect(RING_STYLE).toContain("height:23px");
  });

  it("the world map rings a place saved from search once the card opens, and only that save", () => {
    const src = readFileSync(join(process.cwd(), "src/components/world/WorldMap.tsx"), "utf8");
    expect(src).toMatch(/ringNext\.current = `wish:\$\{saved\.id\}`/);
    expect(src).toMatch(/if \(ringNext\.current === p\.key\)/);
    expect(src).toContain("ringKeyframes()");
  });
});
