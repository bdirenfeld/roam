import { describe, expect, it } from "vitest";
import type { Card, Day } from "@/types/database";
import { dayPadding, dayView, pickableDays, pileLabel } from "./dayPins";

// Tuscany, 24 – 29 Aug 2027, as it stands: the flight out of Toronto, the villa near Lucca, a day in Florence.
const days = [24, 25, 26, 27, 28, 29].map((n, i) => ({ id: `d${n}`, trip_id: "t", day_number: i + 1, date: `2027-08-${n}` })) as unknown as Day[];
let n = 0;
const card = (title: string, day: string | null, sub: string, lat: number, lng: number, start: string | null = null, over: Partial<Card> = {}) => ({
  id: `c${++n}`, trip_id: "t", day_id: day, status: day ? "in_itinerary" : "interested", position: n, start_time: start, end_time: null, details: {}, place_id: title,
  place: { id: title, title, type: "activity", sub_type: sub, lat, lng, google_place_id: `g-${title}`, address: null }, ...over,
}) as unknown as Card;

const toronto = card("Pearson", "d24", "flight_arrival", 43.68, -79.61, "19:00");
const villaIn = card("Villa Zambaldi", "d25", "hotel", 43.8299, 10.4497, "15:00");
const car = card("Pisa car rental", "d25", "car_rental", 43.687, 10.3943, "12:30");
const kitchen = card("My Tuscan Kitchen", "d27", "guided", 43.5844, 10.7564, "09:40");
const ciacco = card("Ciacco", "d27", "restaurant", 43.8419, 10.5027, "18:30");
const vivoli = card("Vivoli", "d28", "dessert", 43.7699, 11.2601, "14:00");
const david = card("David", "d28", "museum", 43.7767, 11.2593, "10:00");
const bike = card("Lucca walls", "d26", "self_directed", 43.8431, 10.5032, "09:30");
const savedVivoli = card("Vivoli", null, "dessert", 43.7699, 11.2601);
const savedCiacco = card("Ciacco", null, "restaurant", 43.8419, 10.5027);
const savedPark = card("Boboli", null, "park", 43.7633, 11.257);
const cards = [toronto, villaIn, car, kitchen, ciacco, vivoli, david, bike, savedVivoli, savedCiacco, savedPark];
const on = (d: string, list = cards) => dayView(d, list, days, "2027-09-05");

describe("the days that can be picked", () => {
  it("those with a stop on the trip's map: not an empty one, nor the one with only the flight from home", () => {
    expect(Array.from(pickableDays(cards)).sort()).toEqual(["d25", "d26", "d27", "d28"]);
  });
  it("a trip with nothing planned has none; saved places alone make no day", () => {
    expect(pickableDays([savedPark, { ...savedVivoli, day_id: "d25" } as Card]).size).toBe(0);
  });
});

describe("one day on the map", () => {
  it("numbers the stops in the day's own order, not the order they came in", () => {
    expect([on("d28").numbers.get(david.id), on("d28").numbers.get(vivoli.id)]).toEqual([1, 2]);
  });
  it("fades the other days, keeps saved places, and draws each place once", () => {
    const v = on("d28");
    expect([v.role(david), v.role(bike), v.role(savedPark)]).toEqual(["stop", "other", "saved"]);
    // Vivoli is a stop today and Ciacco is planned for the 27th: their saved copies step aside.
    expect([v.role(savedVivoli), v.role(savedCiacco)]).toEqual(["hidden", "hidden"]);
    const again = card("Lucca walls", "d27", "self_directed", 43.8431, 10.5032, "15:00");
    const two = on("d28", [...cards, again]);
    expect([two.role(bike), two.role(again)]).toEqual(["other", "hidden"]);
  });
  it("the bed that night has the star: beside the day's stops, or as one of them", () => {
    const away = on("d27");
    expect(away.role(villaIn)).toBe("home");
    expect([Array.from(away.starred), away.numbers.has(villaIn.id)]).toEqual([[villaIn.id], false]);
    const arrival = on("d25");
    expect([arrival.role(villaIn), arrival.numbers.get(villaIn.id), arrival.starred.has(villaIn.id)]).toEqual(["stop", 2, true]);
    expect(on("d24").starred.size).toBe(0); // the night in the air
  });
  it("a day trip is framed on the day, not the villa 65 km away; a day near it takes the villa in", () => {
    expect(on("d28").frame).toEqual([[11.2593, 43.7767], [11.2601, 43.7699]]);
    expect(on("d27").frame).toContainEqual([10.4497, 43.8299]);
  });
  it("the airport at home never pulls the frame across the ocean, unless it is all there is", () => {
    const home = card("Pearson", "d28", "flight_arrival", 43.68, -79.61, "20:00");
    expect(on("d28", [...cards, home]).frame.every(([lng]) => lng > 0)).toBe(true);
    expect(on("d24").frame).toEqual([[-79.61, 43.68]]);
  });
});

describe("a pile's number", () => {
  it("a run of three or more is a range; anything else is listed", () => {
    expect([[3], [5, 4], [3, 1, 2], [1, 2, 4]].map(pileLabel)).toEqual(["3", "4 · 5", "1 – 3", "1 · 2 · 4"]);
  });
});

describe("room round a framed day", () => {
  const box = (width: number, height: number, left = 0, top = 0) => ({ left, top, width, height, right: left + width, bottom: top + height });
  it("upright, the stops land above the open calendar", () => {
    const p = dayPadding(box(360, 620), box(284, 290, 12, 270));
    expect(p.bottom).toBe(620 - 270 + 14);
  });
  it("sideways and on a computer, beside it", () => {
    expect(dayPadding(box(715, 338), box(302, 222, 12, 60)).left).toBe(12 + 302 + 30);
    expect(dayPadding(box(1280, 656, 0, 64), box(302, 300, 12, 360)).left).toBe(344);
  });
  it("always leaves the map some room, or Mapbox would not move at all", () => {
    for (const [w, h] of [[320, 480], [280, 400], [568, 260]]) {
      const p = dayPadding(box(w, h), box(284, 300, 12, h - 350));
      expect(w - p.left - p.right).toBeGreaterThanOrEqual(59);
      expect(h - p.top - p.bottom).toBeGreaterThanOrEqual(59);
    }
  });
});
