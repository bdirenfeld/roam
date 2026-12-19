import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

// 27 Sep 2026: on a computer, Back, search results and a new journey landed
// the owner on the old agenda page. The day page now sends a computer to the
// week with ?day=, and the week opens that day in place. The bug lives between
// the two files, so this reads both.
const dayPage = readFileSync("src/app/(app)/trips/[tripId]/days/[dayId]/page.tsx", "utf8");
const week = readFileSync("src/components/plan/WeekBoard.tsx", "utf8");

describe("a day on a computer opens in the week", () => {
  it("the day page sends a desktop owner or guest to the week with the day", () => {
    expect(dayPage).toMatch(/access !== "none" && !phone && !narrow/);
    expect(dayPage).toMatch(/isPhone\(/);
    expect(dayPage).toContain("/plan?day=${dayId}");
  });
  it("the week reads ?day and opens that day in place, on the right week", () => {
    expect(week).toContain('searchParams.get("day")');
    expect(week).toMatch(/setWeekIdx\(pageOf\(startsRef\.current, i\)\)/);
    expect(week).toMatch(/weekStarts\(days\.map/);
    expect(week).toMatch(/setFocusDayId\(id\)/);
  });
});

describe("the week carries the entry check", () => {
  it("renders EntryLine, since a computer no longer opens the day page", () => {
    expect(week).toContain("<EntryLine");
  });
});

// 19 Dec 2026: the old day-column board is gone. A narrow screen on the week
// (a phone on "Desktop site") goes to the phone's day, keeping ?day, and the
// day page lets it stay instead of sending it back to the week.
describe("a narrow screen leaves the week for the phone's day", () => {
  const sw = readFileSync("src/components/plan/PlanSwitch.tsx", "utf8");
  it("the switch sends it on with the day asked for, and never mounts the old board", () => {
    expect(sw).toContain('narrowDayHref(props.trip.id, props.initialDays, searchParams.get("day"))');
    expect(sw).toContain("router.replace(href)");
    expect(sw).not.toMatch(/import PlanBoard/);
  });
  it("the day page keeps a narrow arrival instead of looping it back", () => {
    expect(dayPage).toContain('?.narrow === "1"');
  });
});
