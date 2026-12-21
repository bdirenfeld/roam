import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// 6 Oct 2026: both maps open already framed on their pins — no glide from the
// destination to them. Motion is kept for going somewhere you asked to go.
describe("maps open on the pins, without a zoom", () => {
  it.each([
    ["src/components/map/FullMapClient.tsx", "padding: 80, maxZoom: 15"],
    ["src/components/day/DayMap.tsx", "padding: 50, maxZoom: 14"],
  ])("%s fits its pins without animating", (file, opts) => {
    const src = readFileSync(join(process.cwd(), file), "utf8");
    expect(src).toContain(`map.fitBounds(bounds, { ${opts}, animate: false })`);
  });
});

// 21 Dec 2026, Brennan: "it goes to like a map, then jerks to the map with the
// pins". Framing on load meant the destination showed until every tile was in.
describe("maps are framed before they load, not after", () => {
  const before = (file: string, call: string) => {
    const src = readFileSync(join(process.cwd(), file), "utf8");
    const made = src.indexOf("new mb.Map("), at = src.indexOf(call, made), load = src.indexOf('map.once("load"', made);
    expect(made).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(made);
    expect(at).toBeLessThan(load);
  };
  it("the trip map: pins, then frame, then load", () => {
    before("src/components/map/FullMapClient.tsx", "\n      frame();");
    before("src/components/map/FullMapClient.tsx", "MARKERS.set(card.id, { marker: mbMarker");
  });
  it("the week's map", () => before("src/components/plan/WeekMap.tsx", "\n      frameJourney();"));
  it("the day map does not wait for a load at all", () => {
    expect(readFileSync(join(process.cwd(), "src/components/day/DayMap.tsx"), "utf8")).not.toMatch(/map\.on(ce)?\("load"/);
  });
});
