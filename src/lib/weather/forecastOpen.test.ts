import { describe, it, expect, beforeEach } from "vitest";
import { keepForecastOpen, forecastStaysOpen } from "./forecastOpen";

describe("the phone forecast stays open from day to day", () => {
  beforeEach(() => keepForecastOpen(null));

  it("starts closed", () => {
    expect(forecastStaysOpen("trip-a")).toBe(false);
  });
  it("once opened, the next day of the same journey comes up open", () => {
    keepForecastOpen("trip-a");
    expect(forecastStaysOpen("trip-a")).toBe(true);
  });
  it("does not follow him into another journey", () => {
    keepForecastOpen("trip-a");
    expect(forecastStaysOpen("trip-b")).toBe(false);
  });
  it("closing it closes it for the days that follow", () => {
    keepForecastOpen("trip-a");
    keepForecastOpen(null);
    expect(forecastStaysOpen("trip-a")).toBe(false);
  });
});
