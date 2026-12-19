import { describe, it, expect } from "vitest";
import { startSteps, createDays, type StartCard } from "./startHere";
import type { Card } from "@/types/database";
import japan from "./fixtures/japan-start.json";

/** A new journey's two ways to start: each goes on its own (1 Oct 2026). */

const hotel: StartCard = { day_id: "d1", status: "in_itinerary", place: { type: "logistics", sub_type: "hotel" } };
const flight: StartCard = { day_id: "d1", status: "in_itinerary", place: { type: "logistics", sub_type: "flight_arrival" } };
const car: StartCard = { day_id: "d2", status: "in_itinerary", details: { title: "Pick up rental car · Hertz", drop_off: "2027-09-04" }, place: { type: "logistics", sub_type: "transit" } };
const savedSight: StartCard = { day_id: null, status: "interested", place: { type: "activity", sub_type: "self_directed" } };
const plannedDinner: StartCard = { day_id: "d3", status: "in_itinerary", place: { type: "food", sub_type: "restaurant" } };
const note: StartCard = { day_id: "d1", status: "in_itinerary", details: { title: "Pack sunscreen" }, place: null };

describe("a new journey's two ways to start", () => {
  it("nothing on it: both", () => {
    expect(startSteps([])).toEqual({ upload: true, find: true, plan: false, fresh: true });
  });
  it("a note is not a start: both still", () => {
    expect(startSteps([note])).toEqual({ upload: true, find: true, plan: false, fresh: true });
  });
  it("the hotel uploaded: Find places stays (Brennan, 1 Oct 2026)", () => {
    expect(startSteps([hotel])).toEqual({ upload: false, find: true, plan: false, fresh: true });
  });
  it("a flight, or a rental car, counts as a booking", () => {
    expect(startSteps([flight]).upload).toBe(false);
    expect(startSteps([car]).upload).toBe(false);
  });
  it("a place only saved: Upload stays until a booking is on a day", () => {
    expect(startSteps([savedSight]).upload).toBe(true);
    expect(startSteps([savedSight]).find).toBe(false);
  });
  it("a hotel only saved as an idea is not a booking; a cut place is not a start", () => {
    expect(startSteps([{ ...hotel, day_id: null, status: "interested" }]).upload).toBe(true);
    expect(startSteps([{ ...savedSight, status: "cut" }]).find).toBe(true);
  });
  it("the phone's other days: no Upload a booking (Brennan, 2 Oct 2026)", () => {
    expect(startSteps([], { firstDay: false }).upload).toBe(false);
    expect(startSteps([], { firstDay: true }).upload).toBe(true);
    expect(startSteps([hotel], { firstDay: true }).upload).toBe(false);
  });
  it("a stop planned on a day: Upload and Find go, booking or not (Brennan, 2 Oct 2026)", () => {
    expect(startSteps([plannedDinner])).toEqual({ upload: false, find: false, plan: false, fresh: false });
    // A place on a day but still only "interested", or cut, is not a planned stop.
    expect(startSteps([{ ...plannedDinner, status: "interested" }]).upload).toBe(true);
    expect(startSteps([{ ...plannedDinner, status: "cut" }]).upload).toBe(true);
    // A note on a day is not a stop either.
    expect(startSteps([note]).upload).toBe(true);
  });
  it("his Japan journey as stored: 94 cards, 46 planned: no Upload or Find", () => {
    const cards = japan.cards as StartCard[];
    expect(cards).toHaveLength(94);
    expect(cards.filter((c) => c.day_id && c.status === "in_itinerary")).toHaveLength(46);
    expect(startSteps(cards, { firstDay: true })).toEqual({ upload: false, find: false, plan: false, fresh: false });
  });
});

describe("Create my trip: offered by the host, in place of Find places (19 Dec 2026)", () => {
  it("an empty journey: Upload and Create my trip, no Find places", () => {
    expect(startSteps([], { create: true })).toEqual({ upload: true, find: false, plan: true, fresh: true });
  });
  it("stays after the first stop is planned while the host still offers it", () => {
    expect(startSteps([plannedDinner], { create: true })).toEqual({ upload: false, find: false, plan: true, fresh: false });
  });
  it("not offered: as before", () => {
    expect(startSteps([], { create: false })).toEqual({ upload: true, find: true, plan: false, fresh: true });
  });
});

describe("createDays: the days Create my trip could still fill, by the planner's rules", () => {
  const ds = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}`, date: `2028-05-${String(10 + i).padStart(2, "0")}`, day_number: i + 1 }));
  const sight = (day: string) => ({ id: `s-${day}`, day_id: day, status: "in_itinerary", start_time: "10:00:00", end_time: "12:00:00", details: {}, place: { type: "activity", sub_type: "sight", title: "Duomo", lat: 43.7, lng: 11.2 } }) as unknown as Card;
  it("an empty four days: the middle two; the travel days at either end are never empty days", () => {
    expect(createDays(ds(4), [], false)).toEqual(["d2", "d3"]);
  });
  it("a day with something to do on it is not open; a saved place is not on a day", () => {
    expect(createDays(ds(4), [sight("d2")], false)).toEqual(["d3"]);
    expect(createDays(ds(4), [{ ...sight("d2"), day_id: null, status: "interested" } as unknown as Card], false)).toEqual(["d2", "d3"]);
  });
  it("once the draft has filled what it will, nothing is left though a day off is still empty", () => {
    const d = ds(9);
    const full = d.slice(1, 6).map((x) => sight(x.id)).concat(d.slice(7, 8).map((x) => sight(x.id)));
    // d2–d6 planned: five busy days, so d7 is the day off; d8 planned; d9 travels home.
    expect(createDays(d, full, false)).toEqual([]);
    // With children the run is four: d7 still a day off, nothing else open.
    expect(createDays(d, full, true)).toEqual([]);
    // Two days planned: d4 on is open again, minus the day off after five.
    expect(createDays(d, full.slice(0, 2), false)).toEqual(["d4", "d5", "d6", "d8"]);
  });
});
