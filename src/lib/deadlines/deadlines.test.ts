import { describe, it, expect } from "vitest";
import { isDone, validZone, zoneName, whenLabel, timesLine, onSaleLine, nextDue, ordered, toIcs, type Deadline } from "./deadlines";

// The Japan trip's deadlines (29 Nov 2026, mock approved).
const d = (id: string, title: string, due: string, tz: string | null, extra: Partial<Deadline> = {}): Deadline =>
  ({ id, trip_id: "jp", title, due_at: due, time_zone: tz, card_id: null, done_at: null, ...extra });
const ghibli = d("g", "Ghibli Museum tickets", "2028-03-10T10:00:00+09:00", "Asia/Tokyo", { card_id: "c-ghibli" });
const bus = d("b", "Takayama to Kanazawa bus", "2028-03-06T09:00:00+09:00", "Asia/Tokyo");
const usj = d("u", "USJ Express Pass", "2028-03-01T10:00:00+09:00", "Asia/Tokyo");
const flights = d("f", "Flights for April 2028", "2027-05-03T09:00:00-04:00", "America/Toronto", { done_at: "2027-05-03T14:00:00Z" });
const NOW = new Date("2028-03-05T12:00:00-05:00"); // Sunday 5 March 2028, noon in Toronto

describe("booking deadlines (29 Nov 2026)", () => {
  it("done when ticked, or when its card is booked", () => {
    expect(isDone(flights, new Set())).toBe(true);
    expect(isDone(ghibli, new Set())).toBe(false);
    expect(isDone(ghibli, new Set(["c-ghibli"]))).toBe(true);
  });
  it("time zones are checked and named", () => {
    expect(validZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(validZone("Mars/Base")).toBeNull();
    expect([zoneName("Asia/Tokyo"), zoneName("America/St_Johns")]).toEqual(["Tokyo", "St Johns"]);
  });
  it("10:00 AM Tokyo reads as Thursday 8:00 PM in Toronto, the night before", () => {
    expect(timesLine(ghibli.due_at, "Asia/Tokyo", "America/Toronto")).toBe("10:00 AM Tokyo · Thu 8:00 PM your time");
    expect(timesLine(flights.due_at, "America/Toronto", "America/Toronto")).toBe("9:00 AM your time");
    expect(onSaleLine(ghibli.due_at, "Asia/Tokyo", "America/Toronto")).toBe("Fri 10 Mar, 10:00 AM Tokyo");
  });
  it("the pill: passed, tonight, in days, in weeks, a date far off", () => {
    expect(whenLabel(usj.due_at, NOW, "Asia/Tokyo")).toEqual({ label: "Passed", tone: "late" });
    expect(whenLabel(ghibli.due_at, NOW, "Asia/Tokyo").label).toMatch(/^In [45] days$/);
    expect(whenLabel("2028-04-10T10:00:00+09:00", NOW, "Asia/Tokyo")).toEqual({ label: "In 5 weeks", tone: "" });
    expect(whenLabel("2028-09-10T10:00:00+09:00", NOW, "Asia/Tokyo").label).toBe("Sep 10, 2028");
  });
  it("the Journeys card shows the next open one in its last two weeks; booked or passed ones don't count", () => {
    expect(nextDue([ghibli, bus, usj, flights], new Set(), NOW)?.id).toBe("b");
    expect(nextDue([ghibli, usj], new Set(["c-ghibli"]), NOW)).toBeNull();
    expect(nextDue([d("x", "far", "2028-06-01T10:00:00+09:00", "Asia/Tokyo")], new Set(), NOW)).toBeNull();
  });
  it("open by date, then done", () => {
    const o = ordered([ghibli, flights, bus, usj], new Set());
    expect(o.open.map((x) => x.id)).toEqual(["u", "b", "g"]);
    expect(o.done.map((x) => x.id)).toEqual(["f"]);
  });
  it("the calendar: one 30-minute event per deadline at its moment in UTC, named Book…, alerting a day and 15 minutes before", () => {
    const ics = toIcs([{ d: ghibli, trip: "Japan" }], NOW, "https://roam-roan.vercel.app");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20280310T010000Z");
    expect(ics).toContain("DTEND:20280310T013000Z");
    expect(ics).toContain("SUMMARY:Book Ghibli Museum tickets");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("TRIGGER:-PT15M");
    expect(ics.split("BEGIN:VALARM").length - 1).toBe(2);
    expect(ics).toContain("UID:g@roam");
    expect(ics).toContain("DESCRIPTION:Japan · 10:00 AM Tokyo");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });
});

describe("a local time in a city's zone to the moment itself", () => {
  it("10:00 AM Tokyo on 10 Mar 2028 is 01:00 UTC; Toronto summer time is UTC-4", async () => {
    const { zonedToUtc } = await import("./deadlines");
    expect(zonedToUtc("2028-03-10", "10:00", "Asia/Tokyo")).toBe("2028-03-10T01:00:00.000Z");
    expect(zonedToUtc("2027-05-03", "09:00", "America/Toronto")).toBe("2027-05-03T13:00:00.000Z");
    expect(zonedToUtc("2027-12-03", "09:00", "America/Toronto")).toBe("2027-12-03T14:00:00.000Z");
    expect(zonedToUtc("2028-03-10", "25:00", "Asia/Tokyo")).toBeNull();
    expect(zonedToUtc("2028-03-10", "10:00", "Nowhere/City")).toBeNull();
  });
});

describe("the calendar link", () => {
  it("Google gets it by URL; Apple and Outlook open webcal://", async () => {
    const { calendarLinks } = await import("./deadlines");
    const l = calendarLinks("https://roam-roan.vercel.app", "abcDEF123_-abcDEF123_-xy");
    expect(l.webcal).toBe("webcal://roam-roan.vercel.app/api/calendar/abcDEF123_-abcDEF123_-xy.ics");
    expect(l.google).toBe("https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Froam-roan.vercel.app%2Fapi%2Fcalendar%2FabcDEF123_-abcDEF123_-xy.ics");
  });
});
