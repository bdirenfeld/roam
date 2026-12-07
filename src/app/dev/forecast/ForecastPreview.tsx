"use client";

import DayStrip from "@/components/day/DayStrip";
import PhoneForecast from "@/components/day/PhoneForecast";
import type { DayWeather } from "@/lib/weather";
import type { Day } from "@/types/database";

const fill = (base: number, over: Record<number, number> = {}) => Array.from({ length: 24 }, (_, h) => over[h] ?? base);
const temps = [26, 26, 25, 25, 25, 25, 26, 27, 28, 29, 30, 31, 32, 33, 33, 32, 31, 30, 29, 28, 28, 27, 27, 26];

function weather(high: number, low: number, code: number, wet: boolean): DayWeather {
  return {
    high_c: high, low_c: low, condition_code: code, precip_probability_max: wet ? 85 : 5, wind_speed_max: 12, snow: false,
    hourly_temp: temps,
    hourly_precip: wet ? fill(5, { 14: 70, 15: 80, 16: 85, 17: 60, 18: 35 }) : fill(0),
    hourly_condition_codes: wet ? fill(0, { 12: 2, 13: 2, 14: 61, 15: 63, 16: 63, 17: 61, 18: 3, 19: 3 }) : fill(code),
  };
}

const DAYS: Day[] = Array.from({ length: 9 }, (_, i) => ({
  id: `d${i}`, trip_id: "t", date: `2026-12-${String(5 + i).padStart(2, "0")}`, day_number: i + 1,
  day_name: null, narrative_position: null, theme: null, created_at: "",
}));

export default function ForecastPreview({ which, closed }: { which: string; closed: boolean }) {
  const wet = which !== "steady";
  const byDate: Record<string, DayWeather> = {};
  DAYS.forEach((d, i) => { byDate[d.date] = weather(33 - (i % 3), 24 - (i % 2), [0, 2, 61, 0, 3, 95, 0, 1, 2][i], false); });
  byDate[DAYS[2].date] = weather(33, 24, wet ? 61 : 0, wet);
  return (
    <div className="min-h-[100dvh] bg-white">
      <div className="h-[58px] px-4 flex flex-col justify-center">
        <p className="text-[16px] font-semibold" style={{ color: "#1A1A2E" }}>Monday 7 December</p>
        <p className="text-[12px]" style={{ color: "rgba(26,26,46,0.6)" }}>33° / 24° · {wet ? "rain from 2pm" : "clear"}</p>
      </div>
      <DayStrip days={DAYS} activeDayId="d2" tripId="t" onDaySelect={() => {}} outlook={closed ? null : byDate} />
      <PhoneForecast id="weather-expansion" expanded={!closed} weather={byDate[DAYS[2].date]} nowHour={which === "today" ? 14 : null} />
      <div className="mx-4 h-44 rounded-2xl bg-slate-100" />
      {["Breakfast", "Gateway of India", "Lunch", "Museum"].map((row) => (
        <div key={row} className="mx-4 border-b border-slate-200 py-5 text-[16px] text-slate-800">{row}</div>
      ))}
    </div>
  );
}
