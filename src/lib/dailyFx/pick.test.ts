import { describe, it, expect } from "vitest";
import { DAILY_FX_KINDS, holidayFor, isBirthday, weatherFx, pickDailyFx, localDateKey, WIND_KMH, readPlayed, playScope, alreadyPlayed, markScope, START_DELAY_MS, replayKind, type FxWeather } from "./pick";

/** A day that is `code` all day long unless hours are given. */
function day(code: number, over: Partial<FxWeather> = {}): FxWeather {
  return { condition_code: code, wind_speed_max: 10, snow: false, hourly_condition_codes: Array(24).fill(code), ...over };
}

describe("holidayFor", () => {
  it("knows the three fixed days", () => {
    expect(holidayFor("2026-12-25")).toBe("xmas");
    expect(holidayFor("2027-01-01")).toBe("newyear");
    expect(holidayFor("2027-02-14")).toBe("valentine");
  });
  it("knows Lunar New Year by its moving date", () => {
    expect(holidayFor("2027-02-06")).toBe("lunar");
    expect(holidayFor("2028-01-26")).toBe("lunar");
    expect(holidayFor("2028-02-06")).toBeNull();
  });
  it("leaves every other day alone, including the ones dropped from the mock", () => {
    expect(holidayFor("2027-10-31")).toBeNull(); // Halloween
    expect(holidayFor("2027-07-01")).toBeNull(); // Canada Day
    expect(holidayFor("2026-12-24")).toBeNull();
    expect(holidayFor("2026-12-31")).toBeNull();
  });
});

describe("isBirthday", () => {
  it("matches month and day, whatever the year", () => {
    expect(isBirthday(["1984-04-03"], "2027-04-03")).toBe(true);
    expect(isBirthday(["1984-04-03"], "2027-04-04")).toBe(false);
  });
  it("ignores people with no birth date", () => {
    expect(isBirthday([null, undefined, ""], "2027-04-03")).toBe(false);
  });
  it("plays a 29 February birthday on the 28th when there is no 29th", () => {
    expect(isBirthday(["2020-02-29"], "2027-02-28")).toBe(true);
    expect(isBirthday(["2020-02-29"], "2028-02-28")).toBe(false);
    expect(isBirthday(["2020-02-29"], "2028-02-29")).toBe(true);
  });
});

describe("weatherFx", () => {
  it("a thunderstorm beats everything", () => {
    expect(weatherFx(day(95, { snow: true }), 12)).toBe("storm");
  });
  it("snow, by code or by snowfall", () => {
    expect(weatherFx(day(73), 12)).toBe("snow");
    expect(weatherFx(day(3, { snow: true }), 12)).toBe("snow");
  });
  it("rain", () => {
    expect(weatherFx(day(61), 9)).toBe("rain");
    expect(weatherFx(day(80), 9)).toBe("rain");
  });
  it("rain this morning and clear now is the rainbow", () => {
    const hours = Array(24).fill(0);
    hours[7] = 61; hours[8] = 61;
    expect(weatherFx(day(61, { hourly_condition_codes: hours }), 14)).toBe("rainbow");
    // Before the rain has happened it is not a rainbow yet: the day is still a rain day.
    expect(weatherFx(day(61, { hourly_condition_codes: hours }), 6)).toBe("rain");
  });
  it("fog", () => {
    expect(weatherFx(day(45), 8)).toBe("fog");
  });
  it("a clear day is sunny, however hot (the heat animation was dropped)", () => {
    expect(weatherFx(day(0), 12)).toBe("sun");
    expect(weatherFx({ ...day(0), high_c: 41 } as FxWeather, 12)).toBe("sun");
    expect(DAILY_FX_KINDS).not.toContain("heat");
  });
  it("a windy dry day is wind", () => {
    expect(weatherFx(day(2, { wind_speed_max: WIND_KMH }), 12)).toBe("wind");
    expect(weatherFx(day(2, { wind_speed_max: WIND_KMH - 1 }), 12)).toBeNull();
  });
  it("a clear sky after dark is the night, not the sun", () => {
    expect(weatherFx(day(0), 22)).toBe("night");
    expect(weatherFx(day(0), 2)).toBe("night");
  });
  it("plain cloud plays nothing, day or night", () => {
    expect(weatherFx(day(3), 12)).toBeNull();
    expect(weatherFx(day(2), 12)).toBeNull();
    expect(weatherFx(day(3), 23)).toBeNull();
  });
  it("copes with a forecast that has no hourly codes", () => {
    expect(weatherFx(day(61, { hourly_condition_codes: [] }), 12)).toBe("rain");
  });
});

describe("pickDailyFx", () => {
  it("holiday, then birthday, then weather", () => {
    expect(pickDailyFx({ date: "2026-12-25", birthday: true, weather: "snow" })).toBe("xmas");
    expect(pickDailyFx({ date: "2026-12-26", birthday: true, weather: "snow" })).toBe("birthday");
    expect(pickDailyFx({ date: "2026-12-26", birthday: false, weather: "snow" })).toBe("snow");
    expect(pickDailyFx({ date: "2026-12-26", birthday: false, weather: null })).toBeNull();
  });
});

describe("localDateKey", () => {
  it("is the local calendar day, zero padded", () => {
    expect(localDateKey(new Date(2027, 0, 5, 23, 30))).toBe("2027-01-05");
  });
});

describe("once per trip per day (6 Dec 2026)", () => {
  const today = "2026-12-06";
  it("lets each journey play once, and keeps the record only for today", () => {
    let p = readPlayed(null, today);
    expect(alreadyPlayed(p, "trip-a")).toBe(false);
    p = markScope(p, "trip-a");
    expect(alreadyPlayed(p, "trip-a")).toBe(true);
    expect(alreadyPlayed(p, "trip-b")).toBe(false);
    const kept = JSON.stringify(p);
    expect(alreadyPlayed(readPlayed(kept, today), "trip-a")).toBe(true);
    expect(alreadyPlayed(readPlayed(kept, "2026-12-07"), "trip-a")).toBe(false);
  });
  it("on a holiday it plays once for the whole app, then nothing else", () => {
    expect(playScope("2026-12-25", "trip-a", "xmas")).toBe("app");
    expect(playScope(today, "trip-a", "sun")).toBe("trip-a:sun");
    expect(playScope(today, null, "sun")).toBeNull();
    const p = markScope(readPlayed(null, "2026-12-25"), "app");
    expect(alreadyPlayed(p, "trip-b")).toBe(true);
  });
  it("plays once per kind of weather: the same sky is quiet, a new one plays", () => {
    const sun = playScope(today, "trip-a", "sun")!;
    const storm = playScope(today, "trip-a", "storm")!;
    const p = markScope(readPlayed(null, today), sun);
    expect(alreadyPlayed(p, sun)).toBe(true);     // sunny again at noon: quiet
    expect(alreadyPlayed(p, storm)).toBe(false);  // the 3pm storm still plays
    expect(alreadyPlayed(p, playScope(today, "trip-b", "sun")!)).toBe(false); // another journey's sun
    expect(alreadyPlayed(markScope(p, storm), storm)).toBe(true);
  });
  it("starts a fresh day from the old single-date format or junk", () => {
    expect(readPlayed("2026-12-06", today)).toEqual({ date: today, done: [] });
    expect(readPlayed("{not json", today)).toEqual({ date: today, done: [] });
    expect(readPlayed(JSON.stringify({ date: today, done: ["a", 3] }), today)).toEqual({ date: today, done: ["a"] });
  });
  it("waits a beat before starting", () => {
    expect(START_DELAY_MS).toBe(1000);
  });
});

// The play button on the day map (25 Dec 2026, Brennan): only when something played today.
describe("replayKind: what the play button brings back", () => {
  const today = "2026-12-06";
  const note = (date: string, ...done: string[]) => ({ date, done });
  it("nothing played today: no button", () => {
    expect(replayKind(note(today), "trip-a", true)).toBeNull();
    expect(replayKind(readPlayed(null, today), "trip-a", true)).toBeNull();
  });
  it("the weather comes back on today only, and only on its own journey", () => {
    const p = note(today, "trip-a:sun");
    expect(replayKind(p, "trip-a", true)).toBe("sun");
    expect(replayKind(p, "trip-a", false)).toBeNull();
    expect(replayKind(p, "trip-b", true)).toBeNull();
  });
  it("sun, then the 3pm storm: the storm", () => {
    expect(replayKind(note(today, "trip-a:sun", "trip-b:rain", "trip-a:storm"), "trip-a", true)).toBe("storm");
  });
  it("a holiday comes back on any day of any journey", () => {
    const p = note("2026-12-25", "app");
    expect(replayKind(p, "trip-a", false)).toBe("xmas");
    expect(replayKind(p, "trip-b", true)).toBe("xmas");
  });
  it("a birthday comes back on any day of its journey", () => {
    const p = note(today, "trip-a:birthday");
    expect(replayKind(p, "trip-a", false)).toBe("birthday");
    expect(replayKind(p, "trip-b", false)).toBeNull();
  });
  it("junk in the note is never played", () => {
    expect(replayKind(note(today, "trip-a:heat", "trip-a"), "trip-a", true)).toBeNull();
  });
});
