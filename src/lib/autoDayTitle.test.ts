import { describe, it, expect } from "vitest";
import type { DayWithCards } from "@/types/database";
import { autoDayTitle } from "./autoDayTitle";

type Spec = { sub?: string; title?: string; status?: string; details?: Record<string, unknown> };
const day = (...cards: Spec[]): DayWithCards => ({
  id: "d", date: "2027-08-24", theme: null,
  cards: cards.map((c, i) => ({
    id: `c${i}`, status: c.status ?? "planned", start_time: null, end_time: null,
    details: c.details ?? null,
    place: c.sub ? { title: c.title ?? c.sub, sub_type: c.sub } : null,
  })),
}) as unknown as DayWithCards;

const flight = { sub: "flight_arrival", title: "Toronto to Florence" };
const leg = { sub: "self_directed", title: "Drive to the airport", details: { mode: "drive", from: { title: "Home", lat: 43.7, lng: -79.4 } } };

describe("the first day of a trip", () => {
  it("is a Travel day when the flight is all that is on it", () => {
    expect(autoDayTitle(day(flight), true, false)).toBe("Travel day");
  });
  it("is a Travel day with the ride to the airport on it too", () => {
    expect(autoDayTitle(day(leg, flight), true, false)).toBe("Travel day");
  });
  it("is still a Travel day with a note or a maybe beside the flight", () => {
    expect(autoDayTitle(day(flight, { details: { title: "Passports" } }, { sub: "restaurant", status: "interested" }), true, false)).toBe("Travel day");
  });
  it("is an Arrival once there is a stay or anything else planned", () => {
    expect(autoDayTitle(day(flight, { sub: "hotel", title: "11 Howard" }), true, false)).toBe("Arrival");
    expect(autoDayTitle(day(flight, { sub: "restaurant", title: "Dinner" }), true, false)).toBe("Arrival");
  });
  it("ignores a card that was cut", () => {
    expect(autoDayTitle(day(flight, { sub: "hotel", status: "cut" }), true, false)).toBe("Travel day");
  });
});

describe("the last day", () => {
  it("stays a Departure, flight alone or not", () => {
    expect(autoDayTitle(day(flight), false, true)).toBe("Departure");
    expect(autoDayTitle(day(flight, { sub: "restaurant", title: "Lunch" }), false, true)).toBe("Departure");
  });
});
