import { describe, expect, it } from "vitest";
import type { Card } from "@/types/database";
import { isRealPlace, journeyCoords } from "./journeyFrame";

const card = (id: string, place: Record<string, unknown> | null, extra: Partial<Card> = {}) =>
  ({ id, place, status: "in_itinerary", day_id: "d1", details: null, ...extra }) as unknown as Card;

describe("journeyFrame: what the journey map frames", () => {
  it("real places only: no skeleton, no place without coordinates", () => {
    expect(isRealPlace(card("a", { lat: 43.7, lng: 11.2, title: "Uffizi", type: "attraction" }))).toBe(true);
    expect(isRealPlace(card("b", { lat: 43.7, lng: 11.2, title: "Lunch", type: "restaurant" }))).toBe(false);
    expect(isRealPlace(card("c", { lat: 43.7, lng: 11.2, title: "Lunch Lady", type: "restaurant", google_place_id: "g" }))).toBe(true);
    expect(isRealPlace(card("d", { lat: null, lng: 11.2, title: "Somewhere" }))).toBe(false);
    expect(isRealPlace(card("e", null))).toBe(false);
  });

  it("Tuscany: the stops and Pisa, not the home airport", () => {
    const cards = [
      card("yyz", { lat: 43.6777, lng: -79.6248, title: "YYZ", type: "transport", sub_type: "flight_departure", google_place_id: "g1" }),
      card("pisa", { lat: 43.6839, lng: 10.3927, title: "Pisa airport", type: "transport", sub_type: "flight_arrival", google_place_id: "g2" }),
      card("villa", { lat: 43.8429, lng: 10.5027, title: "Villa near Lucca", type: "hotel", google_place_id: "g3" }),
      card("david", { lat: 43.7768, lng: 11.2589, title: "David", type: "attraction", google_place_id: "g4" }),
    ];
    expect(journeyCoords(cards)).toEqual([[10.3927, 43.6839], [10.5027, 43.8429], [11.2589, 43.7768]]);
  });
});
