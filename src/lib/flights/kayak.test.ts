import { describe, it, expect } from "vitest";
import { kayakOptions, kayakPassengers, kayakStart, type KayakResponse } from "./kayak";
import { wayLine } from "./shortlist";
// Four results from a real KAYAK sandbox search, YYZ ⇄ FCO 10–20 Mar 2027 (1 Dec 2026; prices are mocked).
import sample from "./kayakSample.json";

describe("KAYAK flight search (1 Dec 2026)", () => {
  it("names who's flying in KAYAK's codes", () => {
    expect(kayakPassengers([{ type: "adult" }, { type: "adult" }, { age: 17 }, { age: 12 }, { age: 9 }, { age: 2 }, { age: 1 }]))
      .toEqual(["ADT", "ADT", "YTH", "YTH", "CHD", "CHD", "INL"]);
  });

  it("asks for each way, in KAYAK's cabin names", () => {
    expect(kayakStart({ from: "YYZ", to: "PSA", out: "2027-08-27", back: "2027-09-05", pax: ["ADT", "CHD"], cabin: "premium_economy" })).toEqual({ searchStartParameters: {
      cabin: "premiumEconomy", passengers: ["ADT", "CHD"],
      legs: [
        { origin: { locationType: "airports", airports: ["YYZ"] }, destination: { locationType: "airports", airports: ["PSA"] }, date: "2027-08-27" },
        { origin: { locationType: "airports", airports: ["PSA"] }, destination: { locationType: "airports", airports: ["YYZ"] }, date: "2027-09-05" },
      ],
    } });
    expect(kayakStart({ from: "YYZ", to: "PSA", out: "2027-08-27", back: null, pax: ["ADT"], cabin: "economy" }).searchStartParameters.legs).toHaveLength(1);
  });

  it("reads a real answer: both ways, their flights, the cheapest seller and its link", () => {
    const opts = kayakOptions(sample as KayakResponse);
    expect(opts).toHaveLength(4);
    const first = opts[0];
    expect(first).toMatchObject({ price: 447, currency: "USD", stops: 1, bookingUrl: "https://affiliates.kayak.com/sandbox-clickout" });
    expect(first.airline).toMatch(/^SAS|Scandinavian/);
    expect(wayLine(first.ways[0])).toBe("YYZ 17:10 → FCO 11:05 (+1) · 11 h 55 m · 1 stop (CPH) · SK950, SK681");
    expect(first.ways[1]).toMatchObject({ from: "FCO", to: "YYZ", departDate: "2027-03-20", minutes: 2025 });
    expect(first.minutes).toBe(715 + 2025);
    // Three airlines on one itinerary are all named.
    expect(opts[1].ways[0].flights).toEqual(["AT211", "IB1356", "FR2436"]);
    expect(opts[1].airline.split(" + ")).toHaveLength(3);
  });

  it("skips results it can't piece together, and errors are not results", () => {
    const broken: KayakResponse = { ...(sample as KayakResponse), legs: {} };
    expect(kayakOptions(broken)).toEqual([]);
    expect(kayakOptions({ errorCode: "INVALID_API_KEY" })).toEqual([]);
    const noPrice: KayakResponse = { ...(sample as KayakResponse), results: (sample as KayakResponse).results!.map((r) => ({ ...r, bookingOptions: [] })) };
    expect(kayakOptions(noPrice)).toEqual([]);
  });
});
