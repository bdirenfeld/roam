import { describe, it, expect } from "vitest";
import type { Card, Day, Trip } from "@/types/database";
import { TripCopy, HOLD_MS } from "./tripCopy";

/** Whose version of a stop wins, the phone's or the server's (20 Dec 2026, phone-first). */
const trip = { id: "t", title: "Japan", notes: null } as unknown as Trip;
const days = [{ id: "d1", theme: null }, { id: "d2", theme: null }] as unknown as Day[];
const card = (id: string, day: string, o: object = {}) => ({ id, day_id: day, status: "in_itinerary", position: 1, start_time: "10:00", ...o }) as unknown as Card;
const free = () => false;
const rows = (...cards: Card[]) => ({ trip, days, cards });
const T = 1_000_000;
const copyOf = (...cards: Card[]) => { const c = new TripCopy(trip, days); c.merge(rows(...cards), T, free); return c; };
const time = (c: TripCopy, day: string, id: string) => c.dayCards(day).find((x) => x.id === id)?.start_time;
/** The open day changes one stop, as the screen reports it. */
const change = (c: TripCopy, day: string, id: string, o: object, at: number) => {
  const before = c.dayCards(day);
  c.shown(day, before, before.map((x) => (x.id === id ? { ...x, ...o } : x)), at);
};

describe("the trip on the phone", () => {
  it("only offers another day once every day is here", () => {
    const c = new TripCopy(trip, days);
    c.seed("d1", rows(card("a", "d1")), T, free);
    expect(c.has("d2")).toBe(false);
    expect(c.dayCards("d1").map((x) => x.id)).toEqual(["a"]);
    c.merge(rows(card("a", "d1"), card("b", "d2")), T, free);
    expect(c.has("d2")).toBe(true);
    expect(c.has("another trip's day")).toBe(false);
  });

  it("an answer asked for before an edit landed cannot undo it, however late it comes", () => {
    const c = copyOf(card("a", "d1"));
    change(c, "d1", "a", { start_time: "12:00" }, T + 100);
    c.wrote("a", T + 100, T + 900);                          // the write lands
    c.merge(rows(card("a", "d1")), T + 500, free);            // asked before that: old
    expect(time(c, "d1", "a")).toBe("12:00");
    c.merge(rows(card("a", "d1", { start_time: "15:00" })), T + 1000, free); // Isha moved it since
    expect(time(c, "d1", "a")).toBe("15:00");
  });

  it("an edit nobody reported holds for ten seconds, and one waiting for signal holds until it is sent", () => {
    const c = copyOf(card("a", "d1"));
    change(c, "d1", "a", { start_time: "12:00" }, T);
    c.merge(rows(card("a", "d1")), T + HOLD_MS - 1, free);
    expect(time(c, "d1", "a")).toBe("12:00");
    c.merge(rows(card("a", "d1")), T + HOLD_MS * 50, (id) => id === "a");
    expect(time(c, "d1", "a")).toBe("12:00");
    c.merge(rows(card("a", "d1")), T + HOLD_MS * 51, free);
    expect(time(c, "d1", "a")).toBe("10:00");
  });

  it("a second edit is not let go by the first one landing", () => {
    const c = copyOf(card("a", "d1"));
    change(c, "d1", "a", { start_time: "12:00" }, T + 10);
    change(c, "d1", "a", { start_time: "13:00" }, T + 500);
    c.wrote("a", T + 10, T + 600);
    c.merge(rows(card("a", "d1", { start_time: "12:00" })), T + 700, free);
    expect(time(c, "d1", "a")).toBe("13:00");
  });

  it("a stop the server added a moment ago is not taken off by an edit to another one", () => {
    const c = copyOf(card("a", "d1"));
    const before = c.dayCards("d1");
    c.merge(rows(card("a", "d1", { start_time: "11:00" }), card("new", "d1")), T + 10, free);
    // The screen still shows `before`, and the person deletes nothing: only an unrelated stop is added.
    c.shown("d1", before, [...before, card("mine", "d1")], T + 20);
    expect(c.dayCards("d1").map((x) => x.id).sort()).toEqual(["a", "mine", "new"]);
    expect(time(c, "d1", "a")).toBe("11:00");
  });

  it("deleted here stays deleted; Undo brings it back; deleted by someone else goes", () => {
    const c = copyOf(card("a", "d1"), card("b", "d1"));
    c.shown("d1", c.dayCards("d1"), c.dayCards("d1").filter((x) => x.id !== "a"), T + 10);
    c.merge(rows(card("a", "d1"), card("b", "d1")), T + 20, free);
    expect(c.dayCards("d1").map((x) => x.id)).toEqual(["b"]);
    c.wrote("a", T + 3000, T + 3100);                          // Undo from the toast, another day on screen
    c.merge(rows(card("a", "d1")), T + 3200, free);
    expect(c.dayCards("d1").map((x) => x.id)).toEqual(["a"]);
  });

  it("moved to another day: gone from here, there at once, once", () => {
    const c = copyOf(card("a", "d1"));
    const before = c.dayCards("d1");
    c.put({ ...before[0], day_id: "d2" }, T + 10);
    c.shown("d1", before, [], T + 10);
    expect(c.dayCards("d1")).toEqual([]);
    expect(c.dayCards("d2").map((x) => x.id)).toEqual(["a"]);
  });

  it("notes and a day's name typed here outlast an older answer", () => {
    const c = copyOf();
    c.setNotes("Passports", T + 10);
    c.nameDay("d1", "Arrival", T + 10);
    c.merge(rows(), T + 20, free);
    expect([c.trip.notes, c.days[0].theme]).toEqual(["Passports", "Arrival"]);
    c.merge(rows(), T + 10 + HOLD_MS, free);
    expect([c.trip.notes, c.days[0].theme]).toEqual([null, null]);
  });

  it("an older page or a saved copy never replaces something newer", () => {
    const c = copyOf(card("a", "d1", { start_time: "12:00" }));
    c.seed("d1", rows(card("a", "d1")), T - 1, free);
    expect(c.merge(rows(card("a", "d1")), T - 1, free)).toBe(false);
    c.restore({ ...rows(card("a", "d1")), at: T - 99 });
    expect(time(c, "d1", "a")).toBe("12:00");
    const cold = new TripCopy(trip, days);
    cold.seed("d1", rows(card("a", "d1", { start_time: "12:00" })), T, free);
    cold.restore({ ...rows(card("a", "d1"), card("b", "d2")), at: T - 99 });
    expect(time(cold, "d1", "a")).toBe("12:00");
    expect(cold.has("d2")).toBe(true);
  });

  it("nothing changed: nobody is told, and the stops are the same objects", () => {
    const c = copyOf(card("a", "d1"));
    const a = c.dayCards("d1")[0];
    let told = 0; c.subscribe(() => { told++; });
    expect(c.merge(rows(card("a", "d1")), T + 5, free)).toBe(false);
    expect(told).toBe(0);
    expect(c.dayCards("d1")[0]).toBe(a);
  });

  it("removed, cut and unscheduled stops are not on a day; hotels and flights are found", () => {
    const c = copyOf(card("a", "d1", { archived: true }), card("b", "d1", { status: "cut" }), card("i", "d1", { status: "interested" }),
      card("h", "d1", { place: { sub_type: "hotel" } }), card("f", "d2", { place: { sub_type: "flight_arrival" } }));
    expect(c.dayCards("d1").map((x) => x.id)).toEqual(["h"]);
    expect(c.stays().map((x) => x.id)).toEqual(["h"]);
    expect(c.flights().map((x) => x.id)).toEqual(["f"]);
  });
});
