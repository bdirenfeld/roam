"use client";

// ── The phone's open forecast (6 Dec 2026) ────────────────────────────────
// One row that fits the screen: eight two-hour columns, 8a to 10p. What goes
// in a column, and when the sky and the rain appear at all, is
// lib/weather/forecastRow.ts (read its header before changing this). The
// coming days are not here: while this is open they sit under their own dates
// in the day strip (DayStrip `outlook`).

import { WeatherIcon, type DayWeather } from "@/lib/weather";
import { forecastRow } from "@/lib/weather/forecastRow";

export default function PhoneForecast({
  id,
  expanded,
  weather,
  nowHour,
}: {
  id: string;
  expanded: boolean;
  weather: DayWeather | null;
  /** The phone's hour when the day on screen is today, else null. */
  nowHour: number | null;
}) {
  const row = weather ? forecastRow(weather, nowHour) : null;
  return (
    <div
      id={id}
      className="overflow-hidden transition-[max-height] duration-300 ease-out bg-white"
      style={{ maxHeight: expanded ? "120px" : "0px" }}
    >
      {row && (
        <div
          data-testid="phone-forecast"
          className="mx-4 mt-1 mb-2 rounded-[10px] px-[6px] py-[6px] grid grid-cols-8"
          style={{ background: "rgba(26,26,46,0.03)" }}
        >
          {row.cells.map((c) => (
            <div
              key={c.label}
              data-now={c.now ? "true" : undefined}
              className="min-w-0 flex flex-col items-center rounded-[7px] py-[5px]"
              style={{ background: c.now ? "rgba(196,98,45,0.12)" : undefined }}
            >
              <div
                className="text-[9.5px] leading-none whitespace-nowrap"
                style={c.now ? { color: "#B0541F", fontWeight: 700 } : { color: "rgba(26,26,46,0.5)" }}
              >
                {c.now ? "Now" : c.label}
              </div>
              {row.showSky && <div className="mt-[5px]"><WeatherIcon category={c.sky} size={14} /></div>}
              <div className="text-[14px] leading-none mt-[6px]" style={{ color: "#1A1A2E" }}>
                {c.temp === null ? "–" : `${c.temp}°`}
              </div>
              {row.showRain && (
                <div className="text-[9.5px] leading-none font-bold mt-[5px] h-[10px]" style={{ color: "#3F6FA5" }}>
                  {c.rain === null ? "" : `${c.rain}%`}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
