import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COLOR, ICON, KINDS } from "./globeMap";

describe("the world map's globe", () => {
  it("every kind has its colour and icon", () => {
    for (const k of KINDS) { expect(COLOR[k]).toMatch(/^#/); expect(ICON[k]).toContain("<path"); }
    expect(new Set(KINDS.map((k) => COLOR[k])).size).toBe(3);
  });
  // One maker, so the globe drawn ahead is the globe the screen would have made.
  it("the world map makes no globe of its own", () => {
    const src = readFileSync(join(process.cwd(), "src/components/world/WorldMap.tsx"), "utf8");
    expect(src).toContain("makeGlobe(");
    expect(src).not.toMatch(/new \w+\.Map\(/);
  });
});
