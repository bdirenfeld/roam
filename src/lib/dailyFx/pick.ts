// ── The once-a-day animation: which one, if any ──────────────────────────
// Brennan, 6 Dec 2026: on the phone, the first open of the day plays a short
// animation over the app — the weather where the journey is that day, or a
// holiday. Mocked first (thirteen kinds plus a birthday), then built.
//
// The rules he agreed:
//   - once per kind of weather, per journey, per day (see "What has played
//     today" below): the same sky never plays twice, a new one does;
//   - a holiday beats a birthday, a birthday beats the weather;
//   - weather only plays on a journey day, from that day's own forecast
//     (lib/weather.tsx), so it is the weather where the journey is;
//   - plain cloud plays nothing. An overcast day is not an occasion.
//
// Pure, so every rule here is tested without a canvas (pick.test.ts). The
// drawing is components/fx/engine.js; the wiring is components/fx/DailyFx.tsx.

export type WeatherFx = "rain" | "storm" | "snow" | "sun" | "fog" | "wind" | "night" | "rainbow";
export type HolidayFx = "xmas" | "newyear" | "lunar" | "valentine";
export type DailyFxKind = WeatherFx | HolidayFx | "birthday";

export const DAILY_FX_KINDS: DailyFxKind[] = [
  "rain", "storm", "snow", "sun", "fog", "wind", "night", "rainbow",
  "xmas", "newyear", "lunar", "valentine", "birthday",
];

/** Lunar New Year moves every year; these are the dates through 2035. After
 *  that it simply stops playing until the list is extended. */
const LUNAR_NEW_YEAR = new Set([
  "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23",
  "2032-02-11", "2033-01-31", "2034-02-19", "2035-02-08",
]);

/** `date` is the phone's own calendar day, "YYYY-MM-DD". */
export function holidayFor(date: string): HolidayFx | null {
  const md = date.slice(5);
  if (md === "12-25") return "xmas";
  if (md === "01-01") return "newyear";
  if (md === "02-14") return "valentine";
  if (LUNAR_NEW_YEAR.has(date)) return "lunar";
  return null;
}

/** True when any birthdate ("YYYY-MM-DD", year ignored) falls on `date`.
 *  29 February birthdays play on 28 February in a year without one. */
export function isBirthday(birthdates: (string | null | undefined)[], date: string): boolean {
  const md = date.slice(5);
  const year = Number(date.slice(0, 4));
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return birthdates.some((b) => {
    if (!b || b.length < 10) return false;
    const bmd = b.slice(5, 10);
    if (bmd === md) return true;
    return bmd === "02-29" && !leap && md === "02-28";
  });
}

const isRainCode = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82);
const isSnowCode = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86;
const isStormCode = (c: number) => c === 95 || c === 96 || c === 99;
const isClearCode = (c: number) => c === 0 || c === 1;

/** The slice of lib/weather's DayWeather this needs. */
export interface FxWeather {
  condition_code: number;
  wind_speed_max: number;
  snow: boolean;
  hourly_condition_codes: number[];
}

/** Windy enough to call it wind (km/h). There is no heat animation: Brennan
 *  dropped it on 6 Dec 2026 (four versions, none read as "hot"), so a hot
 *  clear day is simply sunny. */
export const WIND_KMH = 40;

/**
 * The weather animation for a day, read at `hour` (0–23, the phone's clock,
 * which on a journey is the journey's). Null when the day is just cloud.
 */
export function weatherFx(w: FxWeather, hour: number): WeatherFx | null {
  const day = w.condition_code;
  const hourly = w.hourly_condition_codes ?? [];
  const now = hourly[hour] ?? day;
  const earlier = hourly.slice(0, hour);

  if (isStormCode(day) || isStormCode(now)) return "storm";
  if (isSnowCode(day) || isSnowCode(now) || w.snow) return "snow";
  // It rained earlier today and it is clear now: the rainbow.
  if (isClearCode(now) && earlier.some((c) => isRainCode(c) || isStormCode(c))) return "rainbow";
  if (isRainCode(day) || isRainCode(now)) return "rain";
  if (day === 45 || day === 48 || now === 45 || now === 48) return "fog";
  if (w.wind_speed_max >= WIND_KMH) return "wind";
  const dark = hour >= 21 || hour < 5;
  if (dark) return isClearCode(now) ? "night" : null;
  if (isClearCode(day) || isClearCode(now)) return "sun";
  return null;
}

/** Holiday first, then a birthday, then the weather. */
export function pickDailyFx(input: {
  date: string;
  birthday: boolean;
  weather: WeatherFx | null;
}): DailyFxKind | null {
  return holidayFor(input.date) ?? (input.birthday ? "birthday" : input.weather);
}

/** The phone's calendar day as "YYYY-MM-DD" (local, not UTC). */
export function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// ── What has played today (6 Dec 2026, Brennan: once per trip per day) ────
// He opened three test journeys and only the first played. Now each journey
// plays its own weather (or birthday) the first time it is opened that day.
// A holiday is not about a journey, so it plays once a day for the whole app,
// and on a holiday nothing else plays.

/** What localStorage keeps: the day, and the scopes ("app" or "tripId:kind") that played on it. */
export interface PlayedToday { date: string; done: string[] }

/** Read what was kept. Anything else (an older format, junk, another day) starts the day fresh. */
export function readPlayed(raw: string | null, today: string): PlayedToday {
  try {
    const o = JSON.parse(raw ?? "") as Partial<PlayedToday>;
    if (o && o.date === today && Array.isArray(o.done)) return { date: today, done: o.done.filter((s) => typeof s === "string") };
  } catch { /* fresh day */ }
  return { date: today, done: [] };
}

/**
 * Who a play belongs to: the whole app on a holiday, otherwise the journey and
 * the kind that played. Per kind since 6 Dec 2026 (Brennan: "what happens if
 * the weather changes over the course of the day?"): morning sun does not stop
 * the 3pm storm from playing, but the storm then plays once, not on every open.
 */
export function playScope(today: string, tripId: string | null, kind: DailyFxKind): string | null {
  if (holidayFor(today)) return "app";
  return tripId ? `${tripId}:${kind}` : null;
}

/** True when nothing may play: this scope played today, or a holiday already played. */
export function alreadyPlayed(p: PlayedToday, scope: string): boolean {
  return p.done.includes("app") || p.done.includes(scope);
}

/** What to keep after `scope` plays. */
export function markScope(p: PlayedToday, scope: string): PlayedToday {
  return p.done.includes(scope) ? p : { date: p.date, done: [...p.done, scope] };
}

/**
 * What the play button on the day's map brings back (25 Dec 2026, Brennan:
 * "replay the video of the day if there is one"). Null = no button.
 * A holiday that played comes back on any day of any journey, a birthday on
 * any day of its journey; the weather is about today, so only on today's day.
 * The last one this journey played wins (sun, then the 3pm storm: the storm).
 */
export function replayKind(p: PlayedToday, tripId: string, dayIsToday: boolean): DailyFxKind | null {
  if (p.done.includes("app")) return holidayFor(p.date);
  for (let i = p.done.length - 1; i >= 0; i--) {
    const s = p.done[i];
    if (!s.startsWith(`${tripId}:`)) continue;
    const kind = s.slice(tripId.length + 1) as DailyFxKind;
    if (!DAILY_FX_KINDS.includes(kind)) continue;
    if (kind === "birthday" || dayIsToday) return kind;
  }
  return null;
}

/** How long the screen settles before the animation starts (ms). */
export const START_DELAY_MS = 1000;
