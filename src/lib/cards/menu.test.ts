import { describe, it, expect } from "vitest";
import { canMarkBooked, dayActions, type MenuCard } from "./menu";

const card = (over: Partial<MenuCard>): MenuCard => ({ placeType: null, subType: null, leg: false, legMode: null, flight: false, car: false, stay: false, cruise: false, ...over });

describe("Booked in the ⋯ (6 Dec 2026)", () => {
  it("is offered on what gets booked", () => {
    for (const c of [
      card({ placeType: "activity", subType: "guided" }),
      card({ placeType: "food", subType: "restaurant" }),
      card({ placeType: "logistics", subType: "hotel", stay: true }),
      card({ placeType: "logistics", subType: "flight_departure", flight: true }),
      card({ placeType: "logistics", subType: "car_rental", car: true }),
      card({ placeType: "logistics", subType: "port", cruise: true }),
      card({ placeType: "logistics", subType: "transit", leg: true, legMode: "train" }),
      card({ placeType: "logistics", subType: "transit", leg: true, legMode: "ferry" }),
    ]) expect(canMarkBooked(c)).toBe(true);
  });
  it("is not offered on a grocery, pharmacy, clinic, hospital, pet care, a drive, a café or a sight", () => {
    for (const sub of ["grocery", "pharmacy", "medical", "hospital", "pet_care"]) expect(canMarkBooked(card({ placeType: "logistics", subType: sub }))).toBe(false);
    expect(canMarkBooked(card({ placeType: "logistics", subType: "transit", leg: true, legMode: "drive" }))).toBe(false);
    expect(canMarkBooked(card({ placeType: "logistics", subType: "transit", leg: true, legMode: null }))).toBe(false);
    expect(canMarkBooked(card({ placeType: "food", subType: "coffee" }))).toBe(false);
    expect(canMarkBooked(card({ placeType: "activity", subType: "museum" }))).toBe(false);
    expect(canMarkBooked(card({}))).toBe(false);
  });
});

describe("Move / Repeat / Take off (computer, 6 Dec 2026)", () => {
  it("are all gone on a flight, stay, rental car or cruise card: the booking sets the date", () => {
    for (const c of [card({ flight: true }), card({ stay: true }), card({ car: true }), card({ cruise: true })])
      expect(dayActions(c)).toEqual({ move: false, repeat: false, takeOff: false });
  });
  it("a tour moves and comes off but does not repeat", () => {
    expect(dayActions(card({ placeType: "activity", subType: "guided" }))).toEqual({ move: true, repeat: false, takeOff: true });
  });
  it("everything else keeps all three", () => {
    for (const c of [card({ placeType: "food", subType: "restaurant" }), card({ placeType: "activity", subType: "museum" }), card({ leg: true, legMode: "drive", placeType: "logistics", subType: "transit" })])
      expect(dayActions(c)).toEqual({ move: true, repeat: true, takeOff: true });
  });
});
