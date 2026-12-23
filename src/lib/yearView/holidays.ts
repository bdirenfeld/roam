// ── Long weekends for everyone (When to go, 23 Dec 2026) ──────────────────
// A person's public holidays, from the home city and country in their Profile. Worked
// out by rule, not a list of dates, so nobody has to add a new year. Canada
// and the United States to start; any other country has none yet.
// Brennan's own account uses his kids' school calendar instead (lib/household).

import { homeCountryName } from "@/lib/budget/currency";
import type { SchoolCalendarEntry } from "@/lib/yearView/schoolCalendar";

type Off = { label: string; date: Date };
const on = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The nth Monday (or other weekday) of a month; n = -1 is the last. */
function nth(y: number, m: number, weekday: number, n: number): Date {
  if (n > 0) return on(y, m, 1 + ((weekday - on(y, m, 1).getDay() + 7) % 7) + (n - 1) * 7);
  const last = new Date(y, m, 0);
  return on(y, m, last.getDate() - ((last.getDay() - weekday + 7) % 7));
}
/** Good Friday, from the Gregorian Easter Sunday. */
export function goodFriday(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return on(y, Math.floor(n / 31), (n % 31) + 1 - 2);
}
const shift = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
/** A holiday that falls on a weekend is taken on the Monday (Canada). */
const monday = (d: Date) => shift(d, d.getDay() === 6 ? 2 : d.getDay() === 0 ? 1 : 0);
/** Saturday's is taken on the Friday, Sunday's on the Monday (United States). */
const nearest = (d: Date) => shift(d, d.getDay() === 6 ? -1 : d.getDay() === 0 ? 1 : 0);

/** The third Monday of February, by the name each province gives it. The rest have no holiday that day. */
const FEBRUARY: Record<string, string> = {
  Ontario: "Family Day", Alberta: "Family Day", "British Columbia": "Family Day", Saskatchewan: "Family Day", "New Brunswick": "Family Day",
  Manitoba: "Louis Riel Day", "Nova Scotia": "Heritage Day", "Prince Edward Island": "Islander Day",
};
/** The first Monday of August. */
const AUGUST: Record<string, string> = {
  Ontario: "Civic Holiday", Alberta: "Heritage Day", "British Columbia": "BC Day", Saskatchewan: "Saskatchewan Day",
  Manitoba: "Terry Fox Day", "New Brunswick": "New Brunswick Day", "Nova Scotia": "Natal Day",
};
const REMEMBRANCE = ["Alberta", "British Columbia", "Saskatchewan", "New Brunswick", "Prince Edward Island", "Newfoundland and Labrador"];

const BY_COUNTRY: Record<string, (y: number, region: string) => Off[]> = {
  canada: (y, region) => {
    const christmas = monday(on(y, 12, 25));
    const quebec = region === "Quebec" || region === "Québec";
    return [
      { label: "New Year’s Day", date: monday(on(y, 1, 1)) },
      { label: "Easter", date: goodFriday(y) },
      // The Monday before 25 May.
      { label: "Victoria Day", date: shift(on(y, 5, 24), -((on(y, 5, 24).getDay() + 6) % 7)) },
      { label: "Canada Day", date: monday(on(y, 7, 1)) },
      { label: "Labour Day", date: nth(y, 9, 1, 1) },
      { label: "Thanksgiving", date: nth(y, 10, 1, 2) },
      { label: "Christmas", date: christmas },
      // Boxing Day is a public holiday in Ontario alone.
      ...(region === "Ontario" ? [{ label: "Christmas", date: monday(shift(christmas, 1)) }] : []),
      ...(FEBRUARY[region] ? [{ label: FEBRUARY[region], date: nth(y, 2, 1, 3) }] : []),
      ...(AUGUST[region] ? [{ label: AUGUST[region], date: nth(y, 8, 1, 1) }] : []),
      ...(REMEMBRANCE.includes(region) ? [{ label: "Remembrance Day", date: on(y, 11, 11) }] : []),
      ...(quebec ? [{ label: "Saint-Jean-Baptiste", date: monday(on(y, 6, 24)) }] : []),
    ];
  },
  "united states": (y, region) => {
    const thanks = nth(y, 11, 4, 4);
    return [
      { label: "New Year’s Day", date: nearest(on(y, 1, 1)) },
      { label: "MLK Day", date: nth(y, 1, 1, 3) },
      { label: "Presidents’ Day", date: nth(y, 2, 1, 3) },
      { label: "Memorial Day", date: nth(y, 5, 1, -1) },
      { label: "Juneteenth", date: nearest(on(y, 6, 19)) },
      { label: "Fourth of July", date: nearest(on(y, 7, 4)) },
      { label: "Labor Day", date: nth(y, 9, 1, 1) },
      { label: "Thanksgiving", date: thanks },
      { label: "Thanksgiving", date: shift(thanks, 1) },
      { label: "Christmas", date: nearest(on(y, 12, 25)) },
      ...(region === "Massachusetts" || region === "Maine" ? [{ label: "Patriots’ Day", date: nth(y, 4, 1, 3) }] : []),
      ...(region === "Utah" ? [{ label: "Pioneer Day", date: nearest(on(y, 7, 24)) }] : []),
    ];
  },
};

/** The days off between two dates, soonest first: the country's, and the province's or state's own when it is known. None for a country not listed, or none given. */
export function holidaysFor(country: string | null | undefined, region: string | null, from: Date, to: Date): SchoolCalendarEntry[] {
  const make = BY_COUNTRY[homeCountryName(country) ?? ""];
  if (!make) return [];
  const out: SchoolCalendarEntry[] = [];
  // A year each side: 1 January is sometimes taken in December.
  for (let y = from.getFullYear(); y <= to.getFullYear() + 1; y++) {
    for (const h of make(y, region ?? "")) if (h.date >= from && h.date <= to) out.push({ label: h.label, start: iso(h.date), end: iso(h.date), kind: "stat" });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
