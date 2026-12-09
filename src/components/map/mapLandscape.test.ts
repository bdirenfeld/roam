import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * A phone turned sideways (about 690px wide) is still under md, so the map sat in the 390px
 * phone column with grey either side (Brennan, 9 Dec 2026). globals.css unfolds the column
 * for the map alone; jsdom applies no media queries, so this reads both sources.
 */
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const map = readFileSync(path.join(process.cwd(), "src/components/map/FullMapClient.tsx"), "utf8");

describe("map on a sideways phone", () => {
  it("the map's root carries data-screen=\"map\" for the CSS to find", () => {
    expect(map, "FullMapClient.tsx lost data-screen=\"map\" on its root").toMatch(/<div data-screen="map" className="flex w-full/);
  });

  it("globals.css lets the phone column go full width for the map when sideways", () => {
    const at = css.indexOf("@media (orientation: landscape) and (max-height: 500px)");
    expect(at, "globals.css lost the sideways-phone media query").toBeGreaterThan(-1);
    const block = css.slice(at, css.indexOf("}\n}", at) + 3);
    expect(block).toMatch(/\.mobile-container:has\(\[data-screen="map"\]\)\s*\{\s*max-width:\s*100%;/);
  });
});
