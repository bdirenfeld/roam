// ── The phone's forecast stays open from day to day (6 Dec 2026) ──────────
// Brennan: with the forecast open, picking another day closed it, and the
// whole point of picking the day was to see its two-hourly row. Changing day
// remounts the day screen, so "it is open" cannot live in that screen's state.
// It lives here: open on one journey until he closes it (or opens the
// calendar, or leaves for another journey). Memory only, so a fresh load of
// the app starts closed, as before.

let openFor: string | null = null;

/** The phone forecast was opened on this journey (or closed: null). */
export function keepForecastOpen(tripId: string | null): void {
  openFor = tripId;
}

/** Whether a day of this journey should come up with the forecast open. */
export function forecastStaysOpen(tripId: string): boolean {
  return openFor === tripId;
}
