import { describe, it, expect } from "vitest";
import { forecastRow, RAIN_SHOWN_FROM } from "./forecastRow";

/** 24 hours of one sky, 20 degrees and no rain, unless told otherwise. */
function day(over: { codes?: Record<number, number>; rain?: Record<number, number>; temp?: Record<number, number> } = {}) {
  const fill = (base: number, o?: Record<number, number>) => Array.from({ length: 24 }, (_, h) => o?.[h] ?? base);
  return { condition_code: 0, hourly_condition_codes: fill(0, over.codes), hourly_precip: fill(0, over.rain), hourly_temp: fill(20, over.temp) };
}

describe("forecastRow", () => {
  it("is eight cells, every two hours from 8a to 10p", () => {
    const r = forecastRow(day({ temp: { 8: 24.6, 22: 18.2 } }), null);
    expect(r.cells.map((c) => c.label)).toEqual(["8a", "10a", "12p", "2p", "4p", "6p", "8p", "10p"]);
    expect(r.cells[0].temp).toBe(25);
    expect(r.cells[7].temp).toBe(18);
  });

  it("hides the sky on a day that is the same all day, and shows it when it changes", () => {
    expect(forecastRow(day(), null).showSky).toBe(false);
    const changing = forecastRow(day({ codes: { 14: 61, 16: 61 } }), null);
    expect(changing.showSky).toBe(true);
    expect(changing.cells[3].sky).toBe("rain");
    expect(changing.cells[0].sky).toBe("sunny");
  });

  it("a change at an hour the row does not show does not bring the icons back", () => {
    expect(forecastRow(day({ codes: { 3: 61, 9: 61 } }), null).showSky).toBe(false);
  });

  it("shows rain only from the line up, and only under the wet hours", () => {
    expect(forecastRow(day({ rain: { 14: RAIN_SHOWN_FROM - 1 } }), null).showRain).toBe(false);
    const wet = forecastRow(day({ rain: { 14: 70, 16: 84.6 } }), null);
    expect(wet.showRain).toBe(true);
    expect(wet.cells.map((c) => c.rain)).toEqual([null, null, null, 70, 85, null, null, null]);
  });

  it("marks now on today only, in the two hours it falls in", () => {
    expect(forecastRow(day(), null).cells.some((c) => c.now)).toBe(false);
    const at = (h: number) => forecastRow(day(), h).cells.findIndex((c) => c.now);
    expect(at(8)).toBe(0);
    expect(at(9)).toBe(0);
    expect(at(14)).toBe(3);
    expect(at(15)).toBe(3);
    expect(at(23)).toBe(7);
    expect(at(6)).toBe(-1); // before the row starts
  });

  it("copes with a forecast that has no hourly data", () => {
    const r = forecastRow({ condition_code: 61, hourly_condition_codes: [], hourly_precip: [], hourly_temp: [] }, 12);
    expect(r.cells.every((c) => c.temp === null && c.sky === "rain" && c.rain === null)).toBe(true);
    expect(r.showSky).toBe(false);
  });
});
