/**
 * Booking deadlines live on their card and in the phone's calendar (2 Dec 2026, Brennan approved the
 * flow mock "deadlines-flow-v3b"). There is no "Book by" list in Bookings any more: Roam asks ONCE —
 * the first time a deadline is set on a card, or the next time the trip is opened when an AI set it
 * through the connector — "Remind you to book?", and one tap subscribes the phone to the calendar
 * feed (/api/calendar/<token>.ics), which then keeps itself up to date. "Not now" never asks again;
 * the trip's ··· menu has a Reminders tile to do it later.
 *
 * The pure rules for that live here; components/deadlines/CalendarAsk is the sheet.
 */
import { zoneName, type Deadline } from "./deadlines";
export { eventTitle } from "./deadlines";

/** Where "Add to my calendar" goes: Apple devices open webcal://, Android opens Google, a computer chooses. */
export function calendarTarget(userAgent: string): "webcal" | "google" | "choose" {
  if (/iPhone|iPad|iPod|Macintosh/.test(userAgent)) return "webcal";
  if (/Android/.test(userAgent)) return "google";
  return "choose";
}

/** Ask on opening a trip: the owner, deadlines still to come, no calendar yet, and never told "Not now". */
export function shouldAskOnOpen(o: { owner: boolean; hasToken: boolean; dismissed: boolean; upcoming: number }): boolean {
  return o.owner && !o.hasToken && !o.dismissed && o.upcoming > 0;
}

const time = (d: Date, tz: string) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });

/** "Sat 9 Jan · 8:00 PM (10:00 AM in Tokyo)", the reminder as it will sit in the viewer's calendar. */
export function askPreview(d: Pick<Deadline, "due_at" | "time_zone">, viewerTz: string): string {
  const due = new Date(d.due_at);
  const day = due.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: viewerTz });
  const here = time(due, viewerTz);
  const there = d.time_zone && d.time_zone !== viewerTz ? time(due, d.time_zone) : null;
  return `${day} · ${here}${there && there !== here ? ` (${there} in ${zoneName(d.time_zone)})` : ""}`;
}

/**
 * The time zone a card's Book by is entered in: its own deadline's, else the one the trip's other
 * deadlines use most (an AI sets them in the seller's zone), else the viewer's.
 */
export function cardZone(own: Pick<Deadline, "time_zone"> | null, tripDeadlines: Pick<Deadline, "time_zone">[], viewerTz: string): string {
  if (own?.time_zone) return own.time_zone;
  const n = new Map<string, number>();
  for (const d of tripDeadlines) if (d.time_zone) n.set(d.time_zone, (n.get(d.time_zone) ?? 0) + 1);
  let best: string | null = null;
  n.forEach((c, z) => { if (!best || c > (n.get(best) ?? 0)) best = z; });
  return best ?? viewerTz;
}

/** The card's own line: "10 Jan, 10:00 AM Tokyo" and, when your clock differs, "9 Jan, 8:00 PM your time". */
export function bookByLine(dueISO: string, tz: string | null, viewerTz: string): { there: string; here: string | null } {
  const due = new Date(dueISO);
  const z = tz ?? viewerTz;
  const fmt = (zone: string) => `${due.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: zone })}, ${time(due, zone)}`;
  const there = `${fmt(z)}${tz && tz !== viewerTz ? ` ${zoneName(tz)}` : ""}`;
  const here = tz && tz !== viewerTz && fmt(tz) !== fmt(viewerTz) ? `${fmt(viewerTz)} your time` : null;
  return { there, here };
}

/** The date and time of a moment as the picker shows them in a zone: { date: "2027-01-10", time: "10:00" }. */
export function pickerValue(dueISO: string, tz: string): { date: string; time: string } {
  const due = new Date(dueISO);
  return {
    date: due.toLocaleDateString("en-CA", { timeZone: tz }),
    time: due.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }),
  };
}
