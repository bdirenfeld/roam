import { describe, it, expect } from "vitest";
import { dayMessage } from "./dayMessage";

type Extra = { status?: string; position?: number; details?: unknown; end_time?: string | null; place?: { title: string; type: string; sub_type: string } };
const card = (start: string | null, title: string | null, extra: Extra = {}) => ({
  start_time: start,
  end_time: extra.end_time ?? null,
  position: extra.position ?? 0,
  status: extra.status,
  details: extra.details ?? {},
  place: extra.place ?? (title ? { title, type: "attraction", sub_type: "museum" } : null),
});

describe("dayMessage", () => {
  it("reads as the day's plan: date line, times in order, the rest, the stay, the link", () => {
    const text = dayMessage({
      date: "2026-12-07",
      dayNumber: 3,
      tripTitle: "Italy 2027",
      dayTitle: "Colosseum day",
      stay: "Hotel Artemide",
      link: "https://roam.example/journey/abc",
      cards: [
        card("12:30:00", "Armando al Pantheon"),
        card("09:00:00", "Colosseum"),
        card(null, "Pantheon", { position: 2 }),
        card(null, "Trevi Fountain", { position: 1 }),
        card("16:00:00", null, {
          place: { title: "Hotel Artemide", type: "logistics", sub_type: "transit" },
          details: { mode: "drive", from: { title: "Colosseum", lat: 41.89, lng: 12.49 } },
        }),
      ],
    });
    expect(text).toBe([
      "Italy 2027 · Mon 7 Dec · Day 3 · Colosseum day",
      "",
      "9:00 AM  Colosseum",
      "12:30 PM  Armando al Pantheon",
      "4:00 PM  Drive to Hotel Artemide",
      "Also: Trevi Fountain, Pantheon",
      "",
      "Staying at Hotel Artemide",
      "https://roam.example/journey/abc",
    ].join("\n"));
  });

  it("puts an overnight flight at its landing time, in the day screen's order", () => {
    // Stored as it pushed back (19:45) on the day it lands at 10:20: the day reads it at 10:20, first.
    const text = dayMessage({
      date: "2027-04-22", dayNumber: 1,
      cards: [
        card("13:00:00", "Lunch"),
        card("19:45:00", null, {
          end_time: "10:20:00",
          place: { title: "Flight to Rome", type: "logistics", sub_type: "flight_arrival" },
          details: { departure_time: "19:45" },
        }),
      ],
    });
    expect(text).toBe("Thu 22 Apr · Day 1\n\n10:20 AM  Flight to Rome\n1:00 PM  Lunch");
  });

  it("leaves out saved-only and cut cards, and notes with no name", () => {
    const text = dayMessage({
      date: "2026-12-07", dayNumber: 1, tripTitle: null,
      cards: [
        card("10:00:00", "Hotel option A", { status: "interested" }),
        card("11:00:00", "Dropped", { status: "cut" }),
        card(null, null, { details: { notes: "remember the charger" } }),
        card("13:00:00", "Lunch", { status: "in_itinerary" }),
      ],
    });
    expect(text).toBe("Mon 7 Dec · Day 1\n\n1:00 PM  Lunch");
  });

  it("an untimed day lists its places without 'Also', and an empty day says so", () => {
    expect(dayMessage({ date: "2026-12-08", dayNumber: 2, cards: [card(null, "Beach")] }))
      .toBe("Tue 8 Dec · Day 2\n\nBeach");
    expect(dayMessage({ date: "2026-12-08", dayNumber: 2, cards: [], link: "https://x/j" }))
      .toBe("Tue 8 Dec · Day 2\n\nNothing planned yet.\n\nhttps://x/j");
  });
});
