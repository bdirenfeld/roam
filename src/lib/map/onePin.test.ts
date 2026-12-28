import { describe, it, expect } from "vitest";
import { onePin } from "./onePin";

// Shapes from a real journey on 27 Dec 2026: a place saved in August, the same place put on
// a day by Plan my trip, and a place only saved.
const saved = (id: string, place: string, rec = false) => ({ id, place_id: place, day_id: null, status: "interested", details: rec ? { recommended_by: "Visit" } : {} });
const onDay = (id: string, place: string) => ({ id, place_id: place, day_id: "d1", status: "in_itinerary", details: { plan: { day: "d1", start: null } } });

describe("one pin per place", () => {
  it("a saved place that is on a day keeps the day's pin only", () => {
    const r = onePin([saved("s1", "ostuni"), onDay("p1", "ostuni"), saved("s2", "lecce")]);
    expect(Array.from(r.hidden)).toEqual(["s1"]);
    expect(r.thumbs.size).toBe(0);
  });

  it("the day's pin carries the saved one's thumbs-up", () => {
    const r = onePin([saved("s1", "gallipoli", true), onDay("p1", "gallipoli"), onDay("p2", "gallipoli")]);
    expect(Array.from(r.hidden)).toEqual(["s1"]);
    expect(Array.from(r.thumbs).sort()).toEqual(["p1", "p2"]);
  });

  it("a place only saved, saved twice, or with no place keeps its pins", () => {
    const r = onePin([saved("a", "pescoluse"), saved("b", "pescoluse"), { id: "n", place_id: null, day_id: "d1", status: "in_itinerary" }, { id: "m", place_id: null, day_id: null, status: "interested" }]);
    expect(r.hidden.size).toBe(0);
  });

  it("a saved card with a stale day and a day card that is not on a day do not count as on a day", () => {
    const r = onePin([saved("s1", "x"), { id: "s2", place_id: "x", day_id: "old", status: "interested" }, { id: "p", place_id: "x", day_id: null, status: "in_itinerary" }]);
    expect(r.hidden.size).toBe(0);
  });
});
