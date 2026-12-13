/**
 * Accommodation nights from the stays themselves (12 Dec 2026). The Welcome Conference in New York moved
 * its start from Oct 4 to Oct 3 and its hotel's check-in moved with it, but the budget kept the 2 nights
 * it had saved for a 3-night stay, and the AI had to force totals.accommodation to get the right figure.
 *
 * A stay is one card on its check-in day holding details.check_out (lib/mcp/tools add_stay). The nights
 * are every night from check-in up to (not including) check-out, inside the trip's dates, counted once
 * even when two stays overlap. With no stays the count stays as it was (saved, typed or the trip's).
 */
import type { Assumptions } from "./model";

export interface StaySpan { checkIn: string; checkOut: string }

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Distinct nights the stays cover within [tripStart, tripEnd): a night is named by its evening's date. */
export function stayNightsOf(stays: StaySpan[], tripStart: string, tripEnd: string): number {
  const nights = new Set<string>();
  for (const s of stays) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(s.checkIn) || !/^\d{4}-\d{2}-\d{2}/.test(s.checkOut)) continue;
    for (let t = Date.parse(s.checkIn.slice(0, 10) + "T00:00:00Z"); t < Date.parse(s.checkOut.slice(0, 10) + "T00:00:00Z") && nights.size < 400; t += DAY) {
      const d = iso(t);
      if (d >= tripStart && d < tripEnd) nights.add(d);
    }
  }
  return nights.size;
}

/** The stays on a trip's days, read from cards with details.check_out on a day (any order). */
export function staySpans(days: { id: string; date: string }[], cards: { day_id: string | null; status?: string | null; details?: Record<string, unknown> | null }[]): StaySpan[] {
  const dateOf = new Map(days.map((d) => [d.id, d.date]));
  const out: StaySpan[] = [];
  for (const c of cards) {
    const co = c.details?.check_out;
    const ci = c.day_id ? dateOf.get(c.day_id) : undefined;
    if (typeof co !== "string" || !ci || c.status === "interested" || c.status === "cut") continue;
    out.push({ checkIn: ci, checkOut: co });
  }
  return out;
}

/**
 * The budget's nights follow the stays unless someone typed the count on the Budget page
 * (`nightsTyped`). Days follow too when they were tracking the nights (the default makes them equal).
 */
export function followStayNights(a: Assumptions, stayNights: number): Assumptions {
  if (stayNights < 1 || a.nightsTyped === true || a.nights === stayNights) return a;
  return { ...a, nights: stayNights, ...(a.days === a.nights ? { days: stayNights } : {}) };
}
