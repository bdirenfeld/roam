import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Brennan, 20 Dec 2026: saving a place on the world map sat still for 1.6s; 0.9s of it was a
// weather lookup nobody needs there. The Year view looks the weather up itself when it is missing.
describe("saving a place on the world map", () => {
  const src = readFileSync(join(process.cwd(), "src/components/world/WorldMap.tsx"), "utf8");
  const save = src.slice(src.indexOf("const addPlace"), src.indexOf("const addPlace") + 3000);

  it("never waits on the weather before the card can open", () => {
    expect(save).not.toMatch(/fetchClimate/);
    expect(save).toMatch(/climate: null/);
  });

  it("the Year view still fills in the weather for a place saved without it", () => {
    const year = readFileSync(join(process.cwd(), "src/components/trips/YearView.tsx"), "utf8");
    expect(year).toMatch(/fetchClimate\(dest\.lat, dest\.lng\)/);
  });
});
