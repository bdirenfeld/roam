import { describe, it, expect } from "vitest";
import { called, dayCentre, stayOn, suggestions } from "./suggest";
import type { Card, Day, Trip } from "@/types/database";

const trip = { id: "t", destination: "Lucca, Italy", destination_lat: 43.84, destination_lng: 10.5, start_date: "2027-08-24", end_date: "2027-08-27", party_size: 5, party_ages: [43, 40, 10, 8, 4] } as unknown as Trip;
const days = [24, 25, 26, 27].map((n, i) => ({ id: `d${i}`, date: `2027-08-${n}`, day_number: i + 1 })) as unknown as Day[];
let n = 0;
const card = (day: string | null, title: string, type: string, sub: string, lat = 43.84, lng = 10.45, start: string | null = null) => ({ id: `c${n++}`, day_id: day, place_id: title, status: day ? "in_itinerary" : "interested", start_time: start, place: { title, type, sub_type: sub, lat, lng, address: "Lucca, Italy" } }) as unknown as Card;
const cards = [
  ...["d0", "d1", "d2"].map((d) => card(d, "Villa Zambaldi", "logistics", "hotel")),
  card("d2", "Hotel Two", "logistics", "hotel", 43.77, 11.25), card("d3", "Hotel Two", "logistics", "hotel", 43.77, 11.25),
  card("d0", "Trattoria", "food", "restaurant", 43.84, 10.5, "19:00:00"),
  card("d1", "Guinigi Tower", "activity", "self_directed", 43.843, 10.507, "10:00:00"),
];

describe("what an empty search offers", () => {
  it("asks this trip's own open questions", () => {
    expect(suggestions(trip, days, cards, "2026-12-23").map((s) => s.label)).toEqual([
      "Dinner on Wed 25 Aug", "Ice cream near Guinigi Tower", "Things to do in Lucca", "Rainy day with kids", "Events on your dates",
    ]);
  });
  it("is about tonight once you are there, and about the day picked on the map", () => {
    expect(suggestions(trip, days, cards, "2027-08-25")[0]).toMatchObject({ label: "Dinner tonight", date: "2027-08-25", from: "Villa Zambaldi" });
    expect(suggestions(trip, days, cards, "2026-12-23", "2027-08-26")[0]).toMatchObject({ label: "Dinner on Thu 26 Aug", from: "Hotel Two" });
  });
  it("two grown-ups get coffee and no playground", () => {
    const l = suggestions({ ...trip, party_ages: [43, 40], party_size: 2 }, days, cards, "2026-12-23").map((s) => s.label).join();
    expect(l).toContain("Coffee near Guinigi Tower");
    expect(l).toContain("Supermarket near the villa");
    expect(l).not.toMatch(/kids|Ice cream/);
  });
  it("works on a trip with nothing in it yet", () => {
    expect(suggestions({ ...trip, party_ages: [30], party_size: 1 }, days, [], "2026-12-23").map((s) => s.label)).toEqual(["Things to do in Lucca", "Supermarket in Lucca", "Events on your dates"]);
  });
  it("calls it what they do", () => {
    expect(["Villa Zambaldi", "Hotel Two", "Casa Bella", "Holiday Inn Express"].map(called)).toEqual(["the villa", "the hotel", "Casa Bella", "the hotel"]);
  });
  it("sleeps at the new hotel on the day you change", () => {
    expect(stayOn("2027-08-26", cards, days)?.title).toBe("Hotel Two");
    expect(dayCentre("2027-08-24", cards, days)?.title).toBe("Villa Zambaldi");
    expect(dayCentre("2027-08-24", [], days)).toBeNull();
  });
});
