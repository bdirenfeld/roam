import type { DayWeather } from "@/lib/weather";

// ── What the weather line says after the temperatures ─────────────────────
// One short note about the day, or nothing. The phone's line has about
// 183 px between the header's buttons and also carries the sunset, so every
// phrase here has to stay short ("cool after 3", not "cool after 3 PM"):
// "windy all day" and "chilly evening" are the widest that were measured to
// fit at 375 px (/dev/forecast?case=line). "showers midday" did not, so it is
// "rain midday".

/** The day's one advisory, most important first; null when there is nothing to say. */
export function conditionText(w: DayWeather): string | null {
  const { high_c, low_c, precip_probability_max, wind_speed_max, snow, hourly_precip, hourly_temp } = w;

  // Precipitation and snow have highest priority
  if (snow || precip_probability_max > 30) {
    const morningPrecip = hourly_precip.slice(6, 10).some((p) => p > 30);
    const middayPrecip = hourly_precip.slice(10, 14).some((p) => p > 30);
    const pmPrecip = hourly_precip.slice(14, 20).some((p) => p > 30);

    if (snow) {
      if (morningPrecip && pmPrecip) return "snow all day";
      if (morningPrecip || middayPrecip) return "snow AM";
      if (pmPrecip) return "snow PM";
      return "snow all day";
    }

    if (morningPrecip && pmPrecip) return "rain all day";
    if (middayPrecip && !morningPrecip && !pmPrecip) return "rain midday";
    if (morningPrecip || (middayPrecip && !pmPrecip)) return "light rain AM";
    if (pmPrecip) return "rain PM";
    return "light rain AM";
  }

  // Temp extremes — hot midday
  const middayTemps = hourly_temp.slice(10, 15);
  if (middayTemps.length > 0 && Math.max(...middayTemps) >= 30) return "hot midday";

  // Cold morning (low before 9am)
  const morningTemps = hourly_temp.slice(0, 9);
  if (morningTemps.length > 0 && Math.min(...morningTemps) <= 5) return "cold morning";

  // Chilly evening (low ≤ 5°C overall)
  if (low_c <= 5) return "chilly evening";

  // Big swing — announce when the chill kicks in. The hour stands alone, no
  // AM / PM (7 Dec 2026: with it, this was the one phrase the phone's line cut).
  if (high_c - low_c >= 12 && hourly_temp.length > 0) {
    const peakIdx = hourly_temp.indexOf(Math.max(...hourly_temp));
    const hour12 = peakIdx % 12 || 12;
    return `cool after ${hour12}`;
  }

  // Wind
  if (wind_speed_max > 30) return "windy all day";

  return null;
}

/**
 * The sunset as the line shows it: "19:57" → "7:57". The mark beside it says
 * it is the sunset, so an evening time needs no "PM"; a rare morning one keeps
 * "AM". Null when there is none to show: no value, a malformed one, or the
 * 00:00 the forecast returns where the sun does not set or rise that day.
 */
export function sunsetLabel(sunset: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(sunset ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59 || (h === 0 && min === 0)) return null;
  const clock = `${h % 12 || 12}:${m[2]}`;
  return h < 12 ? `${clock} AM` : clock;
}

/** "2027-08-28T19:57" (the forecast's local time) → "19:57"; null when absent. */
export function sunsetClock(iso: string | null | undefined): string | null {
  const m = /T(\d{2}:\d{2})/.exec(iso ?? "");
  return m ? m[1] : null;
}
