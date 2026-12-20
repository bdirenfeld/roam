import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dropKeyframes, pinMarkup, withoutDropping, DROP_FROM_PX, DROP_MS } from "./dropPin";

describe("a wishlist save drops its pin (20 Dec 2026)", () => {
  it("falls from above, lands, bounces once and ends exactly on the place, visible", () => {
    const k = dropKeyframes();
    expect(k[0].transform).toBe(`translateY(-${DROP_FROM_PX}px)`);
    expect(k[0].opacity).toBe(0);
    const landed = k.filter((f) => f.transform === "translateY(0)");
    expect(landed).toHaveLength(2); // the landing and, after one bounce, the settle
    expect(k.some((f) => /translateY\(-1\dpx\)/.test(String(f.transform)))).toBe(true);
    const end = k[k.length - 1];
    expect(end).toMatchObject({ transform: "translateY(0)", opacity: 1, offset: 1 });
    // Every frame after the first keeps it visible: a frame without opacity would fade it back to the element's 0.
    for (const f of k.slice(1)) expect(f.opacity).toBe(1);
    expect(DROP_MS).toBeLessThanOrEqual(800);
  });

  it("draws the same pin as the map layer, in the colour asked", () => {
    const svg = pinMarkup("#7C83D6", "<path/>");
    expect(svg).toContain('fill="#7C83D6"');
    expect(svg).toContain('width="26" height="32"');
    expect(svg).toContain("<path/>");
  });

  it("keeps the falling pin out of the layer, and nothing else", () => {
    const pins = [{ key: "wish:a" }, { key: "wish:b" }];
    expect(withoutDropping(pins, "wish:a")).toEqual([{ key: "wish:b" }]);
    expect(withoutDropping(pins, null)).toEqual(pins);
  });

  it("the world map drops the pin of a place saved from search, then opens its card", () => {
    const src = readFileSync(join(process.cwd(), "src/components/world/WorldMap.tsx"), "utf8");
    expect(src).toContain("dropKeyframes()");
    expect(src).toMatch(/withoutDropping\(shownPins\(/);
    expect(src).toMatch(/dropThenOpen\(`wish:\$\{saved\.id\}`/);
  });
});
