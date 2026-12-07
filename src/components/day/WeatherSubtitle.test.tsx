// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import WeatherSubtitle from "./WeatherSubtitle";
import type { DayWeather } from "@/lib/weather";

afterEach(cleanup);

const fill = (v: number) => Array.from({ length: 24 }, () => v);
const day = (over: Partial<DayWeather> = {}): DayWeather => ({
  high_c: 31, low_c: 19, condition_code: 0, precip_probability_max: 0, wind_speed_max: 10, snow: false,
  hourly_precip: fill(0), hourly_temp: fill(31), hourly_condition_codes: fill(0), sunset: "19:57", ...over,
});
const line = (weather: DayWeather | null, phone: boolean) =>
  render(<WeatherSubtitle weather={weather} expanded={false} onToggle={() => {}} controlsId="x" target={phone ? "absolute" : undefined} />);

describe("the weather line", () => {
  it("on the phone: temperatures, the note, the sunset, and no arrow", () => {
    line(day(), true);
    const text = screen.getByTestId("weather-line").textContent ?? "";
    expect(text).toContain("31° / 19°");
    expect(screen.getByTestId("weather-note").textContent).toBe("hot midday");
    expect(screen.getByTestId("weather-sunset").textContent).toBe("7:57");
    expect(screen.getByTestId("weather-sunset-mark")).toBeTruthy();
    expect(text).not.toContain("▾");
  });
  it("on a computer the arrow stays, and the sunset is there too", () => {
    line(day(), false);
    expect(screen.getByTestId("weather-line").textContent).toContain("▾");
    expect(screen.getByTestId("weather-sunset").textContent).toBe("7:57");
  });
  it("shows no sunset where the sun does not set, or the forecast has none", () => {
    line(day({ sunset: "00:00" }), true);
    expect(screen.queryByTestId("weather-sunset")).toBeNull();
    expect(screen.queryByTestId("weather-sunset-mark")).toBeNull();
    cleanup();
    line(day({ sunset: undefined }), true);
    expect(screen.queryByTestId("weather-sunset")).toBeNull();
  });
  it("holds its height with no forecast yet", () => {
    const { container } = line(null, true);
    expect(container.querySelector("button")).toBeNull();
  });
});
