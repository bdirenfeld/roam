import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The map's bottom chips are Filter and Day, nowhere else's jobs: planning lives on the
 * empty days (19 Dec 2026) and finding places in the search bar (23 Dec 2026).
 */
const src = readFileSync(path.join(process.cwd(), "src/components/map/FullMapClient.tsx"), "utf8");

describe("map chips: planning stays on the desktop", () => {
  it("no Find places chip either, on any screen: it is inside the search (23 Dec 2026)", () => {
    expect(src).not.toMatch(/find-places|setFindOpen/);
    expect(src).toMatch(/<MapSearch\b/);
  });

  it("no Plan my trip chip at all (19 Dec 2026, Brennan: not on the map, desktop or phone)", () => {
    expect(src).not.toMatch(/data-desktop-only="plan-my-trip"/);
  });

  it("the empty-map hint points at the search", () => {
    expect(src).toMatch(/Search above\./);
    expect(src).not.toMatch(/Tap Find places/);
  
  });
});
