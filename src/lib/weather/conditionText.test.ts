import { describe, it, expect } from "vitest";
import { conditionText, sunsetLabel, sunsetClock } from "./conditionText";
import type { DayWeather } from "@/lib/weather";

const fill = (base: number, over: Record<number, number> = {}) => Array.from({ length: 24 }, (_, h) => over[h] ?? base);

function day(over: Partial<DayWeather> = {}): DayWeather {
  return {
    high_c: 22, low_c: 14, condition_code: 0, precip_probability_max: 0, wind_speed_max: 10, snow: false,
    hourly_precip: fill(0), hourly_temp: fill(18), hourly_condition_codes: fill(0), ...over,
  };
}

describe("conditionText", () => {
  it("says nothing on a plain day", () => {
    expect(conditionText(day())).toBeNull();
  });
  it("puts rain first, by when it falls", () => {
    expect(conditionText(day({ precip_probability_max: 80, hourly_precip: fill(0, { 15: 70, 16: 80 }) }))).toBe("rain PM");
    expect(conditionText(day({ precip_probability_max: 80, hourly_precip: fill(0, { 7: 70 }) }))).toBe("light rain AM");
    expect(conditionText(day({ precip_probability_max: 80, hourly_precip: fill(0, { 11: 70 }) }))).toBe("rain midday");
    expect(conditionText(day({ precip_probability_max: 80, hourly_precip: fill(60) }))).toBe("rain all day");
  });
  it("snow beats rain", () => {
    expect(conditionText(day({ snow: true, hourly_precip: fill(0, { 16: 60 }) }))).toBe("snow PM");
    expect(conditionText(day({ snow: true }))).toBe("snow all day");
  });
  it("a hot midday, a cold morning, a chilly evening", () => {
    expect(conditionText(day({ high_c: 31, hourly_temp: fill(24, { 13: 31 }) }))).toBe("hot midday");
    expect(conditionText(day({ low_c: 3, hourly_temp: fill(12, { 6: 3 }) }))).toBe("cold morning");
    expect(conditionText(day({ low_c: 4, hourly_temp: fill(12, { 22: 4 }) }))).toBe("chilly evening");
  });
  it("a big swing names the hour it turns, with no AM or PM", () => {
    expect(conditionText(day({ high_c: 27, low_c: 14, hourly_temp: fill(16, { 15: 27 }) }))).toBe("cool after 3");
    expect(conditionText(day({ high_c: 27, low_c: 14, hourly_temp: fill(16, { 11: 27 }) }))).toBe("cool after 11");
  });
  it("wind comes last", () => {
    expect(conditionText(day({ wind_speed_max: 40 }))).toBe("windy all day");
  });
  it("never says more than the phone's line was measured to hold", () => {
    // "chilly evening" (14 letters) is the longest phrase measured to fit beside the sunset at 375 px.
    for (let peak = 0; peak < 24; peak++) {
      const phrase = conditionText(day({ high_c: 28, low_c: 12, hourly_temp: fill(14, { [peak]: 28 }) }));
      expect(phrase!.length).toBeLessThanOrEqual(14);
    }
  });
});

describe("sunsetLabel", () => {
  it("drops the PM from an evening sunset", () => {
    expect(sunsetLabel("19:57")).toBe("7:57");
    expect(sunsetLabel("18:05")).toBe("6:05");
    expect(sunsetLabel("12:10")).toBe("12:10");
  });
  it("keeps AM on a rare morning one", () => {
    expect(sunsetLabel("11:48")).toBe("11:48 AM");
  });
  it("shows nothing where the sun does not set, or the value is missing or junk", () => {
    expect(sunsetLabel("00:00")).toBeNull(); // polar night and midnight sun both come back as 00:00
    expect(sunsetLabel(null)).toBeNull();
    expect(sunsetLabel(undefined)).toBeNull();
    expect(sunsetLabel("")).toBeNull();
    expect(sunsetLabel("25:00")).toBeNull();
    expect(sunsetLabel("2027-08-28T19:57")).toBeNull();
  });
});

describe("sunsetClock", () => {
  it("takes the local clock time out of the forecast's value", () => {
    expect(sunsetClock("2027-08-28T19:57")).toBe("19:57");
    expect(sunsetClock("2026-12-07T00:00")).toBe("00:00");
  });
  it("is null when there is none", () => {
    expect(sunsetClock(undefined)).toBeNull();
    expect(sunsetClock("")).toBeNull();
  });
});
