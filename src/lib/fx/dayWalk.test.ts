import { describe, it, expect } from "vitest";
import { walkSteps, walkTiming, stepFor, saveWalk, loadWalk, clearWalk, WALK_TTL_MS, WALK_BUDGET_MS, type DayWalk } from "./dayWalk";

const days = [
  { id: "d3", day_number: 3, date: "2027-07-03" },
  { id: "d1", day_number: 1, date: "2027-07-01" },
  { id: "d2", day_number: 2, date: "2027-07-02" },
  { id: "d4", day_number: 4, date: "2027-07-04" },
];
const pin = (id: string, dayId: string | null) => ({ id, dayId, lat: 1, lng: 2, color: "#000" });

describe("walkSteps", () => {
  it("walks the planned days in trip order and skips days with nothing new", () => {
    const steps = walkSteps(days, [pin("a", "d3"), pin("b", "d1"), pin("c", "d3"), pin("x", null)]);
    expect(steps.map((s) => s.dayId)).toEqual(["d1", "d3"]);
    expect(steps[1].items.map((i) => i.id)).toEqual(["a", "c"]);
    expect(steps[1].items[0]).toEqual({ id: "a", lat: 1, lng: 2, color: "#000" });
  });
});

describe("walkTiming", () => {
  it("a long trip goes quicker per day, so the walk stays about the budget", () => {
    const short = walkTiming(3);
    const long = walkTiming(14);
    expect(long.flightMs).toBeLessThan(short.flightMs);
    const perDay = (t: ReturnType<typeof walkTiming>) => t.flightMs + t.spreadMs + t.holdMs + 250;
    expect(perDay(walkTiming(8)) * 8).toBeLessThanOrEqual(WALK_BUDGET_MS + 500);
    expect(long.flightMs).toBeGreaterThanOrEqual(300);
  });
});

describe("stepFor and the store", () => {
  const walk: DayWalk = { tripId: "t", steps: [{ dayId: "d1", items: [] }, { dayId: "d3", items: [] }], words: { title: "T", dates: "", areas: [] } as unknown as DayWalk["words"], at: 1000 };
  it("finds this day's step, only on its trip and only while fresh", () => {
    expect(stepFor(walk, "t", "d3", 2000)).toBe(1);
    expect(stepFor(walk, "t", "d2", 2000)).toBeNull();
    expect(stepFor(walk, "other", "d1", 2000)).toBeNull();
    expect(stepFor(walk, "t", "d1", 1000 + WALK_TTL_MS + 1)).toBeNull();
    expect(stepFor(null, "t", "d1")).toBeNull();
  });
  it("saves, loads and clears", () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    saveWalk(walk, s);
    expect(loadWalk(s)?.steps.length).toBe(2);
    clearWalk(s);
    expect(loadWalk(s)).toBeNull();
  });
});
