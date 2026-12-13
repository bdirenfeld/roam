/**
 * Event cards (12 Dec 2026): a conference, festival, game or show is its own card, not a place card.
 * It runs from a start to an end (often several days), happens at a venue, has a schedule, and its
 * tickets go through stages. Before this the AI put a conference in as the venue's place card and the
 * dates and programme ended up in notes.
 *
 * The card is an activity/event place of its own (the event's name, pinned at the venue), on its first
 * day, with `details.event`. Its schedule is usually last year's programme moved to this year's dates,
 * so it says so (`schedule_basis`) until the organiser publishes the real one. The app's EventDetail
 * shows it all.
 */

export const TICKETS = ["not_announced", "on_sale", "booked"] as const;
export type Tickets = (typeof TICKETS)[number];
export const TICKET_LABEL: Record<Tickets, string> = { not_announced: "Not announced", on_sale: "On sale", booked: "Booked" };

export interface Session { date: string; time: string | null; end_time: string | null; title: string }
export interface EventInfo {
  start_date: string; end_date: string;
  start_time: string | null; end_time: string | null;
  venue: string | null;
  schedule: Session[];
  /** e.g. "Projected from the 2026 programme"; null when the schedule is the organiser's own for this year. */
  schedule_basis: string | null;
  tickets: Tickets;
  ticket_url: string | null;
}

export class EventInputError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const hhmm = (v: unknown, k: string): string | null => {
  if (v == null || v === "") return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v).trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new EventInputError(`${k} must look like 14:30`);
  return `${m[1].padStart(2, "0")}:${m[2]}`;
};

/** The add_event arguments as details.event, checked. */
export function eventInfo(a: Record<string, unknown>): EventInfo {
  const s = typeof a.start_date === "string" ? a.start_date.trim() : "";
  const e = typeof a.end_date === "string" && a.end_date.trim() ? a.end_date.trim() : s;
  if (!DATE.test(s)) throw new EventInputError("start_date must be YYYY-MM-DD");
  if (!DATE.test(e)) throw new EventInputError("end_date must be YYYY-MM-DD");
  if (e < s) throw new EventInputError("end_date is before start_date");
  const tickets = (a.tickets ?? "not_announced") as Tickets;
  if (!TICKETS.includes(tickets)) throw new EventInputError(`tickets must be one of ${TICKETS.join(", ")}`);
  const raw = Array.isArray(a.schedule) ? a.schedule : [];
  const schedule: Session[] = raw.slice(0, 60).map((x, i) => {
    const r = (x ?? {}) as Record<string, unknown>;
    const d = typeof r.date === "string" ? r.date.trim() : "";
    const title = typeof r.title === "string" ? r.title.trim() : "";
    if (!DATE.test(d) || d < s || d > e) throw new EventInputError(`schedule[${i}].date must be a date from ${s} to ${e}`);
    if (!title) throw new EventInputError(`schedule[${i}].title is required`);
    return { date: d, time: hhmm(r.time, `schedule[${i}].time`), end_time: hhmm(r.end_time, `schedule[${i}].end_time`), title };
  }).sort((x, y) => (x.date + (x.time ?? "")).localeCompare(y.date + (y.time ?? "")));
  const basis = typeof a.schedule_basis === "string" && a.schedule_basis.trim() ? a.schedule_basis.trim().slice(0, 120) : null;
  if (schedule.length && !basis && a.schedule_confirmed !== true) throw new EventInputError("Say where the schedule comes from: schedule_basis, e.g. 'Projected from the 2026 programme', or schedule_confirmed: true when it is the organiser's own for these dates.");
  const url = typeof a.ticket_url === "string" && /^https:\/\//.test(a.ticket_url.trim()) ? a.ticket_url.trim() : null;
  return {
    start_date: s, end_date: e,
    start_time: hhmm(a.start_time, "start_time"), end_time: hhmm(a.end_time, "end_time"),
    venue: typeof a.venue === "string" && a.venue.trim() ? a.venue.trim() : null,
    schedule, schedule_basis: a.schedule_confirmed === true ? null : basis,
    tickets, ticket_url: url,
  };
}

/** details.event read back safely (the app and get_trip); null when the card isn't an event card. */
export function readEvent(details: Record<string, unknown> | null | undefined): EventInfo | null {
  const ev = details?.event as Partial<EventInfo> | undefined;
  if (!ev || typeof ev !== "object" || typeof ev.start_date !== "string") return null;
  return {
    start_date: ev.start_date, end_date: typeof ev.end_date === "string" ? ev.end_date : ev.start_date,
    start_time: ev.start_time ?? null, end_time: ev.end_time ?? null, venue: ev.venue ?? null,
    schedule: Array.isArray(ev.schedule) ? ev.schedule.filter((x) => x && typeof x.date === "string" && typeof x.title === "string") : [],
    schedule_basis: ev.schedule_basis ?? null,
    tickets: TICKETS.includes(ev.tickets as Tickets) ? (ev.tickets as Tickets) : "not_announced",
    ticket_url: ev.ticket_url ?? null,
  };
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const md = (d: string) => `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

/** "Oct 3 – 6", "Sep 30 – Oct 2", "Oct 3". */
export function eventDates(ev: Pick<EventInfo, "start_date" | "end_date">): string {
  if (ev.end_date === ev.start_date) return md(ev.start_date);
  return ev.start_date.slice(5, 7) === ev.end_date.slice(5, 7) ? `${md(ev.start_date)} – ${Number(ev.end_date.slice(8, 10))}` : `${md(ev.start_date)} – ${md(ev.end_date)}`;
}
