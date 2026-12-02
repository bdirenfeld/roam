/**
 * Booking deadlines (29 Nov 2026, mock approved: https://claude.ai/artifact/FseMW2PVdPKcThJjm5yEe1).
 * "Ghibli Museum tickets: on sale Fri 10 Mar, 10:00 AM Tokyo". A moment before the trip in its own
 * time zone, shown also in yours ("Thu 8:00 PM your time"). Done when ticked, or when the card it is
 * for is marked Booked. The Journeys card shows the next one in its last two weeks; one calendar
 * link puts them all in your phone's calendar with an alert.
 */

export interface Deadline {
  id: string;
  trip_id: string;
  title: string;
  due_at: string;
  time_zone: string | null;
  note?: string | null;
  card_id: string | null;
  done_at: string | null;
}

/** Ticked, or its card is booked. */
export function isDone(d: Pick<Deadline, "done_at" | "card_id">, bookedCards: Set<string>): boolean {
  return !!d.done_at || (!!d.card_id && bookedCards.has(d.card_id));
}

/** A real IANA zone, or null. */
export function validZone(tz: unknown): string | null {
  if (typeof tz !== "string" || !tz) return null;
  try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); return tz; } catch { return null; }
}

/** "Asia/Tokyo" → "Tokyo", "America/St_Johns" → "St Johns". */
export function zoneName(tz: string | null): string | null {
  if (!tz) return null;
  const last = tz.split("/").pop() ?? tz;
  return last.replace(/_/g, " ");
}

const DAY = 86_400_000;

/** The pill: "Passed", "Tonight", "Tomorrow", "In 4 days", "In 3 weeks", else the date. */
export function whenLabel(dueISO: string, now: Date, tz: string | null): { label: string; tone: "late" | "soon" | "" } {
  const due = new Date(dueISO);
  const ms = due.getTime() - now.getTime();
  if (ms < 0) return { label: "Passed", tone: "late" };
  const dayOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayOf(due) - dayOf(now)) / DAY);
  if (days === 0) return { label: due.getHours() >= 17 ? "Tonight" : "Today", tone: "soon" };
  if (days === 1) return { label: "Tomorrow", tone: "soon" };
  if (days < 14) return { label: `In ${days} days`, tone: "soon" };
  if (days < 56) return { label: `In ${Math.round(days / 7)} weeks`, tone: "" };
  return { label: due.toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", ...(tz ? { timeZone: tz } : {}) }), tone: "" };
}

const time = (d: Date, tz?: string) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...(tz ? { timeZone: tz } : {}) });
const wd = (d: Date, tz?: string) => d.toLocaleDateString("en-US", { weekday: "short", ...(tz ? { timeZone: tz } : {}) });
const dayNum = (d: Date, tz?: string) => d.toLocaleDateString("en-CA", { ...(tz ? { timeZone: tz } : {}) });

/**
 * The line under the title: "10:00 AM Tokyo · Thu 8:00 PM your time". The second half only when your
 * clock says something different; the weekday only when it falls on another day than there.
 */
export function timesLine(dueISO: string, tz: string | null, viewerTz: string): string {
  const due = new Date(dueISO);
  if (!tz || tz === viewerTz) return `${time(due, viewerTz)} your time`;
  const there = `${time(due, tz)} ${zoneName(tz)}`;
  const here = time(due, viewerTz);
  if (here === time(due, tz)) return there;
  const otherDay = dayNum(due, tz) !== dayNum(due, viewerTz);
  return `${there} · ${otherDay ? `${wd(due, viewerTz)} ` : ""}${here} your time`;
}

/** "Fri 10 Mar, 10:00 AM Tokyo", for the card's own line. */
export function onSaleLine(dueISO: string, tz: string | null, viewerTz: string): string {
  const due = new Date(dueISO);
  const z = tz ?? viewerTz;
  const date = due.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: z });
  return `${date}, ${time(due, z)}${tz && tz !== viewerTz ? ` ${zoneName(tz)}` : ""}`;
}

/** The next deadline still to do, in the next `days`, for the Journeys card. */
export function nextDue<D extends Deadline>(list: D[], bookedCards: Set<string>, now: Date, days = 14): D | null {
  const end = now.getTime() + days * DAY;
  return list.filter((d) => !isDone(d, bookedCards) && Date.parse(d.due_at) >= now.getTime() && Date.parse(d.due_at) <= end)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))[0] ?? null;
}

/** Open first by date, then done; passed-and-open stays at the top so it isn't missed. */
export function ordered<D extends Deadline>(list: D[], bookedCards: Set<string>): { open: D[]; done: D[] } {
  const by = (a: D, b: D) => Date.parse(a.due_at) - Date.parse(b.due_at);
  return { open: list.filter((d) => !isDone(d, bookedCards)).sort(by), done: list.filter((d) => isDone(d, bookedCards)).sort(by) };
}

/** "Book Ghibli Museum tickets": the calendar event's name. A title that already says Book is left alone. */
export function eventTitle(title: string): string {
  const t = title.trim();
  return /^book\b/i.test(t) ? t : `Book ${t}`;
}

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsStamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Lines over 75 octets fold onto the next with a leading space (RFC 5545). */
const fold = (line: string) => { const out: string[] = []; let l = line; while (l.length > 74) { out.push(l.slice(0, 74)); l = " " + l.slice(74); } out.push(l); return out.join("\r\n"); };

/**
 * The calendar everyone subscribes to once (RFC 5545). Each open deadline is a 30-minute event at its
 * moment, in UTC so every phone shows it on its own clock, named "Book …", alerting a day and 15 minutes before.
 */
export function toIcs(items: { d: Deadline; trip: string }[], now: Date, origin: string): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Roam//Booking deadlines//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Roam deadlines", "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"];
  for (const { d, trip } of items) {
    const start = new Date(d.due_at), end = new Date(start.getTime() + 30 * 60_000);
    lines.push("BEGIN:VEVENT", `UID:${d.id}@roam`, `DTSTAMP:${icsStamp(now)}`, `DTSTART:${icsStamp(start)}`, `DTEND:${icsStamp(end)}`,
      fold(`SUMMARY:${icsText(eventTitle(d.title))}`),
      fold(`DESCRIPTION:${icsText([trip, d.time_zone ? `${time(start, d.time_zone)} ${zoneName(d.time_zone)}` : null, d.note].filter(Boolean).join(" · "))}`),
      fold(`URL:${origin}/trips/${d.trip_id}`),
      // Two alerts (2 Dec 2026, Brennan's yes): the day before, so it isn't missed on a night out,
      // and 15 minutes before. Apple and Outlook honour them; Google ignores a subscribed feed's alerts.
      "BEGIN:VALARM", "ACTION:DISPLAY", fold(`DESCRIPTION:${icsText(eventTitle(d.title))}`), "TRIGGER:-P1D", "END:VALARM",
      "BEGIN:VALARM", "ACTION:DISPLAY", fold(`DESCRIPTION:${icsText(eventTitle(d.title))}`), "TRIGGER:-PT15M", "END:VALARM", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

/** "2028-03-10" + "10:00" in "Asia/Tokyo" → the UTC instant, with no date library. */
export function zonedToUtc(date: string, hhmm: string, tz: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date), t = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m || !t || +t[1] > 23 || +t[2] > 59 || !validZone(tz)) return null;
  const want = Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]);
  const offsetAt = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - ms;
  };
  let guess = want - offsetAt(want);
  guess = want - offsetAt(guess);
  return new Date(guess).toISOString();
}

/** The two ways in: Google Calendar's "add by URL", and webcal:// that Apple and Outlook open. */
export function calendarLinks(origin: string, token: string): { google: string; webcal: string } {
  const host = origin.replace(/^https?:\/\//, "");
  const webcal = `webcal://${host}/api/calendar/${token}.ics`;
  return { google: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`, webcal };
}
