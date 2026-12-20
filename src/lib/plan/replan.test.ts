import { describe, it, expect } from "vitest";
import type { Card } from "@/types/database";
import { replanChanges, replanHref, replanMode } from "./replan";

const card = (id: string, o: Partial<Card> & { type?: string | null; plan?: { day: string; start: string | null } }): Card => ({
  id, trip_id: "t", day_id: null, list_id: null, place_id: `p-${id}`, status: "interested", position: 0,
  start_time: null, end_time: null, source_url: null, ai_generated: false, confirmed: false,
  details: o.plan ? { plan: o.plan } : null,
  place: o.type === null ? null : { id: `p-${id}`, title: id, type: o.type ?? "activity" },
  ...o,
} as unknown as Card);

// A journey after Plan it for me, then some of the person's own work.
const cards = [
  card("appUntouched", { day_id: "d1", start_time: "10:00:00", plan: { day: "d1", start: "10:00:00" } }),
  card("appMoved", { day_id: "d2", start_time: "15:00:00", plan: { day: "d1", start: "11:00:00" } }),
  card("appTravel", { day_id: "d2", start_time: "09:00:00", type: null, plan: { day: "d2", start: "09:00:00" } }),
  card("mine", { day_id: "d3", start_time: "12:00:00" }),
  card("myDinner", { day_id: "d3", start_time: "19:00:00", type: "food" }),
  card("hotel", { day_id: "d1", type: "logistics" }),
  card("bookedTour", { day_id: "d2", confirmed: true }),
  card("savedPin", {}),
];
const ids = (l: Card[]) => l.map((c) => c.id).sort();

describe("Replan this journey", () => {
  it("Keep my places: redoes only what Plan it for me added and nobody touched", () => {
    const r = replanChanges(cards, "keep");
    expect(ids(r.remove)).toEqual(["appTravel", "appUntouched"]);
    expect(r.unschedule).toEqual([]);
  });

  it("Start from scratch: clears every planned place; the person's own go back to saved pins", () => {
    const r = replanChanges(cards, "scratch");
    expect(ids(r.remove)).toEqual(["appMoved", "appTravel", "appUntouched"]);
    expect(ids(r.unschedule)).toEqual(["mine", "myDinner"]);
  });

  it("never touches bookings, confirmed cards or saved pins", () => {
    for (const mode of ["keep", "scratch"] as const) {
      const r = replanChanges(cards, mode);
      const touched = [...ids(r.remove), ...ids(r.unschedule)];
      for (const id of ["hotel", "bookedTour", "savedPin"]) expect(touched).not.toContain(id);
    }
  });

  it("lands where Plan it for me does, with the choice in the address", () => {
    expect(replanHref("t1", { phone: true, mode: "keep", tap: "x" })).toBe("/trips/t1/map?create=x&replan=keep");
    expect(replanHref("t1", { phone: false, mode: "scratch", tap: "y" })).toBe("/trips/t1/plan?create=y&replan=scratch");
    expect(replanMode("?create=x&replan=scratch")).toBe("scratch");
    expect(replanMode("?create=x&replan=keep")).toBe("keep");
    expect(replanMode("?create=x")).toBeNull();
    expect(replanMode("?replan=all")).toBeNull();
  });
});
