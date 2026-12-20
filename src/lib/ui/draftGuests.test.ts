import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

/**
 * Plan my trip (28–29 Sep 2026). There is no draft stage: pressing it plans
 * the trip as ordinary cards, with Undo right after and "Remove what Plan my
 * trip added" in the sheet. This checks the doors and that the draft stage
 * stays gone.
 */
const read = (p: string) => readFileSync(p, "utf8");

describe("the doors to Plan my trip", () => {
  it("Create my trip on the empty days opens it; no chip on either map (19 Dec 2026, Brennan)", () => {
    const week = read("src/components/plan/WeekMap.tsx");
    expect(week).toMatch(/<PlanMyTripSheet [^\n]*create=\{creating\}/);
    expect(week).toMatch(/window\.addEventListener\("roam:create-trip", create\)/);
    expect(week).not.toMatch(/>\s*Plan my trip\s*</);
    expect(read("src/components/plan/WeekBoard.tsx")).toMatch(/onPlan=\{\(\) => window\.dispatchEvent\(new Event\("roam:create-trip"\)\)\}/);
    const map = read("src/components/map/FullMapClient.tsx");
    expect(map).toMatch(/takeCreateFlag\(trip\.id/);
    expect(map).not.toMatch(/>\s*Plan my trip\s*</);
    expect(map).toMatch(/<PlanMyTripSheet/);
    expect(read("src/components/day/DayViewClient.tsx")).toMatch(/map\?create=\$\{createTap\(\)\}/);
  });
  it("a plan ends with one \"Journey planned · Undo\" that stays on the journey; Where to stay is in the ⋯ menu (19 Dec 2026)", () => {
    const sheet = read("src/components/plan/PlanMyTripSheet.tsx");
    expect(sheet).toMatch(/message: "Journey planned",\s*stayOn: `\/trips\/\$\{trip\.id\}`/);
    const week = read("src/components/plan/WeekBoard.tsx");
    expect(week).not.toMatch(/data-plan-tray/);
    expect(week).toMatch(/onDraftCreated=\{readOnly \? undefined : draftCreated\}/);
    expect(read("src/components/ui/AppMenu.tsx")).toMatch(/stays=1/);
  });
  it("the sheet can take off what it added", () => {
    expect(read("src/components/plan/PlanMyTripSheet.tsx")).toMatch(/Remove what Plan my trip added/);
  });
});

describe("no draft stage", () => {
  it("no dashed draft, no per-day Keep, no draft bar", () => {
    for (const f of ["src/components/plan/WeekBoard.tsx", "src/components/day/DayViewClient.tsx", "src/components/cards/CardSurface.tsx"]) {
      expect(read(f)).not.toMatch(/isDraft|data-draft|Keep this day|Keep all days/);
    }
  });
  it("Plan my trip and Where to stay share one rule for a base", () => {
    expect(read("src/lib/plan/dayGroups.ts")).toMatch(/export \{ REGION_KM \} from "@\/lib\/stays\/brief"/);
  });
});
