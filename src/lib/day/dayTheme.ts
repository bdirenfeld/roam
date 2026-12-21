/**
 * The colour of the top of the day view on a phone (21 Dec 2026): Profile > Theme,
 * Navy (the default) or White. Only the top changes: the strip of dates, the hours
 * when the weather is open, and the phone's own clock strip. Stored on the account
 * (users.day_theme, migration 038) and kept on the device so the first paint is right.
 */
export type DayTheme = "navy" | "white";

export const DAY_THEME_KEY = "roam:day-theme";
/** Sent on window when Profile changes the theme, so an open day view follows at once. */
export const DAY_THEME_EVENT = "roam:day-theme";

export function parseDayTheme(v: unknown): DayTheme {
  return v === "white" ? "white" : "navy";
}

export interface DayTone {
  /** The top's ground, also the phone's clock strip. */
  bg: string;
  /** The open date, icons. */
  ink: string;
  /** The other dates. */
  dim: string;
  /** "Today" in place of the weekday. */
  today: string;
  /** Under the top; none on navy, where the map meets it. */
  line: string | null;
  /** A quiet fill behind the hours. */
  wash: string;
}

export function dayTone(theme: DayTheme): DayTone {
  return theme === "white"
    ? { bg: "#FFFFFF", ink: "#1A1A2E", dim: "rgba(26,26,46,0.42)", today: "#B0541F", line: "#E6E7EB", wash: "rgba(26,26,46,0.03)" }
    : { bg: "#1A1A2E", ink: "#FFFFFF", dim: "rgba(255,255,255,0.52)", today: "#FF9A5A", line: null, wash: "rgba(255,255,255,0.06)" };
}
