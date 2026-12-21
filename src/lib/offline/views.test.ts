import { describe, it, expect } from "vitest";
import type { Card, Day } from "@/types/database";
import { savedPile, sourceOf, weekDays } from "./views";

const c = (id: string, o: object = {}) => ({ id, day_id: "d1", status: "in_itinerary", place_id: "p", place: { lat: 1, lng: 2 }, ...o }) as unknown as Card;
describe("a trip's rows as the week draws them", () => {
  it("puts scheduled stops on their days and nothing else", () => {
    const w = weekDays([{ id: "d1" }, { id: "d2" }] as Day[], [c("a"), c("b", { day_id: "d2" }), c("s", { status: "interested" })]);
    expect(w.map((d) => d.cards.map((x) => x.id))).toEqual([["a"], ["b"]]);
  });
  it("the saved pile: pinned places without their stale day, the same copy each time", () => {
    const s = c("s", { status: "interested" }), rows = [s, c("a"), c("np", { status: "interested", place_id: null }), c("nc", { status: "interested", place: { lat: null, lng: null } })];
    const one = savedPile(rows), two = savedPile(rows);
    expect(one.map((x) => [x.id, x.day_id])).toEqual([["s", null]]);
    expect(two[0]).toBe(one[0]);
    expect(sourceOf(one[0])).toBe(s);
    expect(s.day_id).toBe("d1");
  });
});
