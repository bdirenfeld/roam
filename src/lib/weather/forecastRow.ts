// ── The phone's forecast row (6 Dec 2026) ─────────────────────────────────
// Brennan, from a mock: the open forecast took a third of the phone screen,
// its Outlook repeated the date strip above it, and 8p and 10p ran off the
// edge. Now it is one row that fits: a time and a temperature every two hours.
// Two things only appear on a day that needs them:
//   - the sky icons, when the sky changes during the day (eight identical suns
//     say nothing the weather line above has not said);
//   - the rain chance, under the hours where rain is likely.
// On today, the current two hours are marked "Now". The coming days moved
// under their own dates in the day strip (DayStrip's `outlook`).
//
// He tried plans pinned on the row and a temperature curve, and dropped both:
// the weather stands on its own, every two hours, so a day can be planned
// around it.

import { getWeatherCategory, HOURLY_INDICES, HOURLY_LABELS, type DayWeather, type WeatherCategory } from "@/lib/weather";

/** Rain is worth a number from here up (%), the line the old strip drew too. */
export const RAIN_SHOWN_FROM = 20;

export interface ForecastCell {
  label: string;
  temp: number | null;
  sky: WeatherCategory;
  /** The chance of rain when it is worth showing, else null. */
  rain: number | null;
  now: boolean;
}

export interface ForecastRow {
  cells: ForecastCell[];
  showSky: boolean;
  showRain: boolean;
}

type RowWeather = Pick<DayWeather, "condition_code" | "hourly_temp" | "hourly_precip" | "hourly_condition_codes">;

/**
 * `nowHour` is the phone's hour (0–23) when the day on screen is today, else
 * null. Before 8 in the morning nothing is marked: the row starts at 8.
 */
export function forecastRow(weather: RowWeather, nowHour: number | null): ForecastRow {
  const nowIndex = nowHour === null || nowHour < HOURLY_INDICES[0]
    ? -1
    : Math.min(HOURLY_INDICES.length - 1, Math.floor((nowHour - HOURLY_INDICES[0]) / 2));
  const cells = HOURLY_INDICES.map((h, i): ForecastCell => {
    const temp = weather.hourly_temp?.[h];
    const rain = weather.hourly_precip?.[h] ?? 0;
    return {
      label: HOURLY_LABELS[i],
      temp: typeof temp === "number" && Number.isFinite(temp) ? Math.round(temp) : null,
      sky: getWeatherCategory(weather.hourly_condition_codes?.[h] ?? weather.condition_code),
      rain: rain >= RAIN_SHOWN_FROM ? Math.round(rain) : null,
      now: i === nowIndex,
    };
  });
  return {
    cells,
    showSky: cells.some((c) => c.sky !== cells[0].sky),
    showRain: cells.some((c) => c.rain !== null),
  };
}
