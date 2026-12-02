import { describe, it, expect } from "vitest";
import { halfHour, carStart, carOptions, pickCars, type KayakCars, type CarOption } from "./cars";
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

  it("only offers cars the party fits in, while any do; automatic_only means it", () => {
    const fleet = [car("mini", 300, 4, 1, false), car("wagon", 420, 5, 4, true), car("van", 600, 7, 5, true), car("suv", 450, 5, 3, false)];
    const five = pickCars(fleet, { seats: 5 });
    expect(five.map((c) => c.id)).not.toContain("mini");
    expect(five.find((c) => c.why.includes("cheapest"))!.id).toBe("wagon");
    expect(five.find((c) => c.why.includes("most room for bags"))!.id).toBe("van");
    expect(pickCars(fleet, { seats: 7 }).map((c) => c.id)).toEqual(["van"]);
    expect(pickCars(fleet, { seats: 12 }).length).toBeGreaterThan(0); // none fit: show what there is
    expect(pickCars(fleet, { automaticOnly: true }).every((c) => c.automatic)).toBe(true);
    expect(pickCars([])).toEqual([]);
  });
});
