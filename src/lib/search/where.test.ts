import { describe, it, expect } from "vitest";
import { called, dayCentre, stayOn } from "./where";
import type { Card, Day } from "@/types/database";

const days = [24, 25, 26, 27].map((n, i) => ({ id: `d${i}`, date: `2027-08-${n}`, day_number: i + 1 })) as unknown as Day[];
let n = 0;
const card = (day: string | null, title: string, type: string, sub: string, lat = 43.84, lng = 10.45, start: string | null = null) => ({ id: `c${n++}`, day_id: day, place_id: title, status: day ? "in_itinerary" : "interested", start_time: start, place: { title, type, sub_type: sub, lat, lng, address: "Lucca, Italy" } }) as unknown as Card;
const cards = [
  ...["d0", "d1", "d2"].map((d) => card(d, "Villa Zambaldi", "logistics", "hotel")),
  card("d2", "Hotel Two", "logistics", "hotel", 43.77, 11.25), card("d3", "Hotel Two", "logistics", "hotel", 43.77, 11.25),
  card("d0", "Trattoria", "food", "restaurant", 43.84, 10.5, "19:00:00"),
  card("d1", "Guinigi Tower", "activity", "self_directed", 43.843, 10.507, "10:00:00"),
];

describe("where a search is", () => {
  it("calls it what they do", () => {
    expect(["Villa Zambaldi", "Hotel Two", "Casa Bella", "Holiday Inn Express"].map(called)).toEqual(["the villa", "the hotel", "Casa Bella", "the hotel"]);
  });
  it("sleeps at the new hotel on the day you change", () => {
    expect(stayOn("2027-08-26", cards, days)?.title).toBe("Hotel Two");
    expect(dayCentre("2027-08-24", cards, days)?.title).toBe("Villa Zambaldi");
    expect(dayCentre("2027-08-24", [], days)).toBeNull();
  });
});
