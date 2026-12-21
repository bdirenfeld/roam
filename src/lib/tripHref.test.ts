import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { tripHref, newJourneyHref } from "./tripHref";

describe("tripHref", () => {
  it("a computer goes straight to the week, a guest's read only (17 Nov 2026); a phone to the day", () => {
    expect(tripHref("t", { phone: false, owner: true, openDayId: "d" })).toBe("/trips/t/plan");
    expect(tripHref("t", { phone: true, owner: true, openDayId: "d" })).toBe("/trips/t/days/d");
    expect(tripHref("t", { phone: false, owner: false, openDayId: "d" })).toBe("/trips/t/plan");
    expect(tripHref("t", { phone: true, owner: false })).toBe("/trips/t");
  });
});

describe("the Journeys page links through tripHref", () => {
  // The bug lived between the links and the redirects; read the links.
  const read = (p: string) => readFileSync(path.resolve(__dirname, "..", p), "utf8");
  it("cards, the year and the past and archived lists use the one rule", () => {
    expect(read("app/(app)/trips/page.tsx")).toMatch(/arrange\(data, phone\)/);
    expect(read("lib/trips/arrange.ts")).toMatch(/tripHref\(/);
    for (const f of ["components/trips/JourneysView.tsx", "components/ui/TripCard.tsx", "components/trip/PastJourneysList.tsx", "components/trips/YearView.tsx"]) {
      expect(read(f), f).not.toMatch(/\/days\/\$\{/);
    }
  });
});

describe("newJourneyHref (19 Dec 2026)", () => {
  it("Plan it for me: the phone's map or the computer's week, making the draft", () => {
    expect(newJourneyHref("t1", { phone: true, planForMe: true, firstDayId: "d1", tap: "x" })).toBe("/trips/t1/map?create=x");
    expect(newJourneyHref("t1", { phone: false, planForMe: true, firstDayId: "d1", tap: "x" })).toBe("/trips/t1/plan?create=x");
  });
  it("I'll plan it myself: Day 1 on a phone, the week on a computer, nothing made", () => {
    expect(newJourneyHref("t1", { phone: true, planForMe: false, firstDayId: "d1" })).toBe("/trips/t1/days/d1");
    expect(newJourneyHref("t1", { phone: false, planForMe: false, firstDayId: "d1" })).toBe("/trips/t1/plan");
  });
  it("no days were made: nothing to fill, so no ?create", () => {
    expect(newJourneyHref("t1", { phone: true, planForMe: true, firstDayId: null })).toBe("/trips/t1");
    expect(newJourneyHref("t1", { phone: false, planForMe: true })).toBe("/trips/t1/plan");
  });
});
