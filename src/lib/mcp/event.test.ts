import { describe, it, expect } from "vitest";
import { eventDates, eventInfo, readEvent } from "./event";

describe("event cards (12 Dec 2026)", () => {
  const conf = {
    start_date: "2027-10-03", end_date: "2027-10-06", venue: "Javits Center, New York", tickets: "on_sale",
    schedule_basis: "Projected from the 2026 programme",
    schedule: [{ date: "2027-10-04", time: "9:00", title: "Keynote" }, { date: "2027-10-03", time: "18:00", end_time: "21:00", title: "Welcome reception" }],
  };
  it("keeps dates, venue, a sorted projected schedule and the ticket stage", () => {
    const ev = eventInfo(conf);
    expect(ev).toMatchObject({ start_date: "2027-10-03", end_date: "2027-10-06", venue: "Javits Center, New York", tickets: "on_sale", schedule_basis: "Projected from the 2026 programme" });
    expect(ev.schedule.map((s) => [s.date, s.time, s.title])).toEqual([["2027-10-03", "18:00", "Welcome reception"], ["2027-10-04", "09:00", "Keynote"]]);
  });
  it("refuses a schedule with no source, a session outside the event, an unknown ticket stage", () => {
    expect(() => eventInfo({ ...conf, schedule_basis: undefined })).toThrow(/schedule_basis/);
    expect(() => eventInfo({ ...conf, schedule: [{ date: "2027-10-09", title: "x" }] })).toThrow(/from 2027-10-03 to 2027-10-06/);
    expect(() => eventInfo({ ...conf, tickets: "sold" })).toThrow(/not_announced, on_sale, booked/);
    expect(() => eventInfo({ ...conf, end_date: "2027-10-01" })).toThrow(/before/);
  });
  it("an organiser's confirmed schedule carries no 'projected' basis; tickets default to not announced", () => {
    const ev = eventInfo({ start_date: "2027-10-03", schedule: [{ date: "2027-10-03", title: "Opening" }], schedule_confirmed: true, schedule_basis: "ignored" });
    expect(ev).toMatchObject({ end_date: "2027-10-03", schedule_basis: null, tickets: "not_announced" });
  });
  it("reads back and labels dates the app's way", () => {
    expect(readEvent({ event: eventInfo(conf) })?.tickets).toBe("on_sale");
    expect(readEvent({ title: "x" })).toBeNull();
    expect(eventDates({ start_date: "2027-10-03", end_date: "2027-10-06" })).toBe("Oct 3 – 6");
    expect(eventDates({ start_date: "2027-09-30", end_date: "2027-10-02" })).toBe("Sep 30 – Oct 2");
    expect(eventDates({ start_date: "2027-10-03", end_date: "2027-10-03" })).toBe("Oct 3");
  });
});
