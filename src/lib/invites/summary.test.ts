import { describe, it, expect } from "vitest";
import { summaryFrom, type SummaryCard } from "./summary";

const days = [{ id: "d1", day_number: 1 }, { id: "d2", day_number: 2 }, { id: "d3", day_number: 3 }];
const card = (day: string, title: string, type: string, sub: string | null, extra: Partial<SummaryCard> = {}): SummaryCard =>
  ({ status: "in_itinerary", day_id: day, position: 0, place: { title, type, sub_type: sub, address: null }, ...extra });

describe("what the invite email says about the trip", () => {
  it("London: the hotel once, the activities in day order, meals and parking left out", () => {
    const s = summaryFrom("London, Ontario, Canada", days, [
      card("d2", "London Children's Museum", "activity", "museum"),
      card("d1", "Homewood Suites by Hilton London Ontario", "logistics", "hotel", { place: { title: "Homewood Suites by Hilton London Ontario", type: "logistics", sub_type: "hotel", address: "45 Bessemer Road, London, ON N6E 0A2" } }),
      card("d2", "Homewood Suites by Hilton London Ontario", "logistics", "hotel"),
      card("d1", "The Canteen", "food", "restaurant"),
      card("d1", "The Factory", "activity", "challenge", { position: 2 }),
      card("d1", "100 kellogg lane parking", "logistics", "parking"),
    ]);
    expect(s.stays).toEqual([{ name: "Homewood Suites by Hilton London Ontario", town: "London" }]);
    expect(s.plans).toEqual(["The Factory", "London Children's Museum"]);
  });
  it("a saved idea is not the plan, and a hotel with no night is not a stay", () => {
    const s = summaryFrom(null, days, [
      card("d1", "Idea", "activity", "museum", { status: "interested" }),
      card("d1", "Maybe hotel", "logistics", "hotel", { status: "interested" }),
      { status: "in_itinerary", day_id: null, place: { title: "Loose", type: "activity", sub_type: null, address: null } },
    ]);
    expect(s.stays).toEqual([]);
    expect(s.plans).toEqual([]);
  });
});
