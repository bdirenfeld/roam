import { describe, it, expect } from "vitest";
import { daysToWarm } from "./warmDays";

const days = Array.from({ length: 10 }, (_, k) => ({ id: `d${k + 1}` }));

describe("days loaded ahead while one is open", () => {
  it("the days either side at once, then the rest of the week nearest first", () => {
    expect(daysToWarm(days, "d5")).toEqual({ now: ["d6", "d4"], idle: ["d7", "d3", "d8", "d2"] });
  });

  it("at the ends of the trip, only the days that exist", () => {
    expect(daysToWarm(days, "d1")).toEqual({ now: ["d2"], idle: ["d3", "d4"] });
    expect(daysToWarm(days, "d10")).toEqual({ now: ["d9"], idle: ["d8", "d7"] });
  });

  it("a one-day trip or an unknown day warms nothing", () => {
    expect(daysToWarm([{ id: "a" }], "a")).toEqual({ now: [], idle: [] });
    expect(daysToWarm(days, "nope")).toEqual({ now: [], idle: [] });
  });
});
