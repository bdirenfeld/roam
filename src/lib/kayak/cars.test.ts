import { describe, it, expect } from "vitest";
import { halfHour, carStart, carOptions, pickCars, underCapacity, bigPartyClass, type KayakCars, type CarOption } from "./cars";
// From a real KAYAK sandbox search at Rome Fiumicino, 10–14 Mar 2027 (1 Dec 2026; prices mocked).
import sample from "./carsSample.json";

const car = (id: string, price: number, seats: number, bags: number, automatic: boolean, extra: Partial<CarOption> = {}): CarOption =>
  ({ id, price, currency: "CAD", car: id, type: null, seats, bags, automatic, agency: null, pickupAt: null, inTerminal: true, freeCancellation: true, payAtPickup: true, unlimitedKm: true, bookingUrl: null, seller: null, why: [], ...extra });

describe("KAYAK cars (1 Dec 2026)", () => {
  it("rounds times to KAYAK's half hours", () => {
    expect(halfHour("13:45", "12:00")).toEqual({ hour: 13, minute: 30 });
    expect(halfHour("09:10", "12:00")).toEqual({ hour: 9, minute: 0 });
    expect(halfHour(null, "10:00")).toEqual({ hour: 10, minute: 0 });
  });

  it("asks for a pick-up place and two times", () => {
    expect(carStart({ pickup: { type: "airport", value: "PSA" }, pickupDate: "2027-08-28", pickupTime: "10:05", dropoffDate: "2027-09-05", dropoffTime: "08:30" })).toEqual({ searchStartParameters: {
      pickup: { location: { type: "airport", value: "PSA" }, date: "2027-08-28", hour: 10, minute: 0 },
      dropoff: { date: "2027-09-05", hour: 8, minute: 30 },
    } });
  });

  it("reads a real answer: the car, seats, bags, gearbox, agency, pick-up spot and link", () => {
    const all = carOptions(sample as KayakCars);
    expect(all).toHaveLength(8);
    expect(all[0]).toMatchObject({ car: "Fiat 500X or similar", type: "Compact SUV", seats: 5, bags: 2, automatic: false, price: 1813, currency: "USD", freeCancellation: true, bookingUrl: "https://affiliates.kayak.com/sandbox-clickout" });
    expect(all[0].agency).toBeTruthy();
    expect(all[0].pickupAt).toMatch(/Fiumicino|Roma|Rome/);
    expect(all[2].price).toBe(1812); // the cheaper of its two sellers
  });

  it("only offers cars the party fits in; automatic_only means it", () => {
    const fleet = [car("mini", 300, 4, 1, false), car("wagon", 420, 5, 4, true), car("van", 600, 7, 5, true), car("suv", 450, 5, 3, false)];
    const five = pickCars(fleet, { seats: 5 });
    expect(five.map((c) => c.id)).not.toContain("mini");
    expect(five.find((c) => c.why.includes("cheapest"))!.id).toBe("wagon");
    expect(five.find((c) => c.why.includes("most room for bags"))!.id).toBe("van");
    expect(pickCars(fleet, { seats: 7 }).map((c) => c.id)).toEqual(["van"]);
    expect(pickCars(fleet, { seats: 12 })).toEqual([]); // none fit: nothing is picked (2 Dec 2026)
    expect(pickCars([car("x", 100, null as never, 2, true)], { seats: 2 })).toEqual([]); // unknown seats is not a fit
    expect(pickCars(fleet, { automaticOnly: true }).every((c) => c.automatic)).toBe(true);
    expect(pickCars([])).toEqual([]);
  });

  it("a party of 7 never gets a small car, labelled or not (2 Dec 2026: Fiat 500, Focus, C3 for seven)", () => {
    const fleet = [
      car("fiat500", 139, 4, 1, false, { type: "Mini" }), car("focus", 139, 5, 2, false, { type: "Compact" }), car("c3", 139, 5, 2, true, { type: "Economy" }),
      car("estate7", 400, 7, 3, true, { type: "Intermediate" }), car("minivan", 430, 7, 4, true, { type: "Minivan" }), car("suv7", 450, 7, 3, true, { type: "Full-size SUV" }),
    ];
    const seven = pickCars(fleet, { seats: 7 });
    expect(seven.length).toBeGreaterThan(0);
    for (const c of seven) expect(c.seats).toBeGreaterThanOrEqual(7);
    expect(seven.find((c) => c.why.includes("best all-round"))!.id).toBe("minivan"); // the class built for it, over the cheaper 7-seat estate
    expect(seven.find((c) => c.why.includes("cheapest"))!.id).toBe("estate7"); // cheapest is still honest
    expect(pickCars(fleet.slice(0, 3), { seats: 7 })).toEqual([]);
  });

  it("knows the big-party classes", () => {
    for (const t of ["Minivan", "Passenger Van", "Full-size SUV", "Premium SUV", "People carrier"]) expect(bigPartyClass(t)).toBe(true);
    for (const t of ["Compact SUV", "Intermediate SUV", "Mini", "Economy", null]) expect(bigPartyClass(t)).toBe(false);
  });

  it("under capacity: the biggest smaller cars, each flagged with how many seats it holds", () => {
    const fleet = [car("mini", 100, 4, 1, false), car("focus", 140, 5, 2, false), car("c3", 130, 5, 3, true), car("unknown", 90, null as never, 1, true)];
    const short = underCapacity(fleet, { seats: 7 });
    expect(short.map((c) => c.id)).toEqual(["c3", "focus", "mini"]);
    expect(short[0].why).toEqual(["UNDER CAPACITY: seats 5 of 7 needed"]);
    expect(short.some((c) => c.why.some((w) => /best|cheapest|value/.test(w)))).toBe(false);
  });
});
