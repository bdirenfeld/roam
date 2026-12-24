import { describe, expect, it } from "vitest";
import { fake, fakeDb } from "@/components/admin/fakeDb";
import { tripPlan } from "./tripPlan";

const card = (o: object) => ({ trip_id: "t", archived: false, status: "in_itinerary", day_id: "d1", start_time: null, end_time: null, position: 0, details: null, place_id: null, ...o });
describe("one trip's plan", () => {
  const s = fake({ tables: {
    days: [{ id: "d1", trip_id: "t", date: "2027-01-05" }, { id: "d2", trip_id: "t", date: "2027-01-06" }],
    cards: [card({ start_time: "19:00:00", place_id: "p" }), card({ start_time: "09:30:00", details: { title: "Walk" } }), card({ archived: true, details: { title: "Gone" } }), card({ status: "interested", day_id: null, details: { title: "Later" } })],
    places: [{ id: "p", title: "Vivoli", sub_type: "restaurant" }],
  } });
  it("is in the day's order, keeps empty days, and leaves out what was removed", async () => {
    expect(await tripPlan(fakeDb(s), "t")).toEqual({ ship: false, saved: ["Later"], days: [{ date: "2027-01-05", items: [{ at: "09:30", name: "Walk" }, { at: "19:00", name: "Vivoli" }] }, { date: "2027-01-06", items: [] }] });
  });
  it("is nothing, not an empty plan, when it couldn't be read", async () => { expect(await tripPlan(fakeDb({ ...s, broken: ["cards"] }), "t")).toBeNull(); });
});
