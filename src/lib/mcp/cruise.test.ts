import { describe, it, expect } from "vitest";
import { cruisePlan, tidyNotes, tidyTitle, tourPhotoQuery } from "./cruise";

describe("a tour's photo search (5 Dec 2026: every tour needs a photo)", () => {
  it("the tour's name and the island", () => {
    expect(tourPhotoQuery("Half-Day Beach Escape: Snorkel, Swim & Turtle Encounters", "Willemstad cruise terminal, Curaçao")).toBe("Beach Escape Snorkel, Swim Turtle Encounters | Willemstad cruise terminal, Curaçao");
    expect(tourPhotoQuery("Speedboat Tour to the Pitons", "2273+QW8, Castries, St Lucia")).toBe("Speedboat Tour to the Pitons | Castries, St Lucia");
    expect(tourPhotoQuery("Farewell Barbados (Tour & Airport Transfer)", null)).toBe("Farewell Barbados");
  });
});

// His dad's Silversea cruise (5 Dec 2026), the case that made this.
const SPIRIT = {
  ship: "Silver Spirit",
  board: { port: "Bridgetown, Barbados", date: "2027-01-04", time: "18:30" },
  disembark: { date: "2027-01-15", time: "07:00" },
  ports: [
    { port: "Castries, Saint Lucia", date: "2027-01-05", arrive: "09:00", depart: "19:00" },
    { port: "Willemstad, Curaçao", date: "2027-01-10", arrive: "08:00", depart: "22:00" },
  ],
  sea_days: ["2027-01-08", "2027-01-12"],
};

describe("add_cruise's plan (5 Dec 2026: Muse made a cruise out of notes)", () => {
  it("boards, calls at each port, marks sea days, and disembarks", () => {
    const rows = cruisePlan(SPIRIT);
    expect(rows.map((r) => [r.kind, r.date, r.title])).toEqual([
      ["board", "2027-01-04", "Board Silver Spirit"],
      ["port", "2027-01-05", "Castries"],
      ["sea", "2027-01-08", "Day at sea"],
      ["port", "2027-01-10", "Willemstad"],
      ["sea", "2027-01-12", "Day at sea"],
      ["disembark", "2027-01-15", "Disembark Silver Spirit"],
    ]);
    expect(rows[0]).toMatchObject({ start: "18:30:00", query: "Bridgetown, Barbados cruise terminal" });
    expect(rows[1]).toMatchObject({ start: "09:00:00", end: "19:00:00", query: "Castries, Saint Lucia", nights: 0 });
    expect(rows[5]).toMatchObject({ start: "07:00:00", query: "Bridgetown, Barbados cruise terminal" });
  });
  it("refuses dates outside the cruise and a backwards cruise", () => {
    expect(() => cruisePlan({ ...SPIRIT, sea_days: ["2027-01-20"] })).toThrow(/outside the cruise/);
    expect(() => cruisePlan({ ...SPIRIT, disembark: { date: "2027-01-03" } })).toThrow(/after board/);
  });
});

describe("note titles lose the clock and plan-speak", () => {
  it("as Muse wrote them", () => {
    expect(tidyTitle("19:00 Dinner onboard — PLANNED")).toBe("Dinner onboard");
    expect(tidyTitle("PROPOSAL — Speedboat Tour to the Pitons and Snorkeling")).toBe("Speedboat Tour to the Pitons and Snorkeling");
    expect(tidyTitle("22:30 Sail-away — ship departs 23:00")).toBe("Sail-away — ship departs 23:00");
    expect(tidyTitle("Kids school drop-off")).toBe("Kids school drop-off");
    expect(tidyTitle("PLANNED")).toBe("PLANNED");
  });
  it("notes drop the booked boilerplate", () => {
    expect(tidyNotes("PLANNED — not booked. Afternoon highlights tour 15:00–18:00.")).toBe("Afternoon highlights tour 15:00–18:00.");
    expect(tidyNotes("Lunch onboard. PLANNED — not booked.")).toBe("Lunch onboard.");
    expect(tidyNotes("Dinner at Miky. Not booked.")).toBe("Dinner at Miky.");
  });
});
