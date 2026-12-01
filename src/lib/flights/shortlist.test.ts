import { describe, it, expect } from "vitest";
import { shortlist, isoMinutes, wayLine, toOption, type DuffelOffer } from "./shortlist";

// One round trip YYZ ⇄ FCO, shaped like Duffel's /air/offer_requests offers.
type Seg = [string, string, string, string, string]; // from, to, departs, arrives, flight
const offer = (id: string, price: number, out: Seg[], back: Seg[], durs: [string, string]): DuffelOffer => ({
  id, total_amount: price.toFixed(2), total_currency: "CAD", owner: { name: out[0][4].startsWith("AC") ? "Air Canada" : "ITA Airways" },
  slices: [out, back].map((segs, i) => ({
    duration: durs[i],
    segments: segs.map(([o, d, dep, arr, f]) => ({ departing_at: dep, arriving_at: arr, origin: { iata_code: o }, destination: { iata_code: d }, marketing_carrier: { iata_code: f.slice(0, 2) }, marketing_carrier_flight_number: f.slice(2) })),
  })),
});

const nonstopDear = offer("o-ac", 6200, [["YYZ", "FCO", "2027-08-26T18:30:00", "2027-08-27T09:05:00", "AC890"]], [["FCO", "YYZ", "2027-09-05T11:00:00", "2027-09-05T14:40:00", "AC891"]], ["PT8H35M", "PT9H40M"]);
const nonstopDearResold = { ...nonstopDear, id: "o-ac-resold", total_amount: "6400.00" };
const oneStopCheap = offer("o-cheap", 4100, [["YYZ", "MUC", "2027-08-26T17:00:00", "2027-08-27T07:00:00", "LH471"], ["MUC", "FCO", "2027-08-27T09:00:00", "2027-08-27T10:30:00", "LH1866"]], [["FCO", "MUC", "2027-09-05T06:00:00", "2027-09-05T07:30:00", "LH1867"], ["MUC", "YYZ", "2027-09-05T09:00:00", "2027-09-05T12:00:00", "LH470"]], ["PT11H30M", "PT12H"]);
const redEyeMid = offer("o-redeye", 5000, [["YYZ", "FCO", "2027-08-26T23:30:00", "2027-08-27T14:00:00", "AZ611"]], [["FCO", "YYZ", "2027-09-05T05:30:00", "2027-09-05T09:30:00", "AZ610"]], ["PT8H30M", "PT10H"]);

describe("flights that make sense for a trip (1 Dec 2026)", () => {
  it("reads Duffel's durations", () => {
    expect(isoMinutes("PT8H35M")).toBe(515);
    expect(isoMinutes("P1DT2H")).toBe(1560);
    expect(isoMinutes("PT")).toBeNull();
    expect(isoMinutes(null)).toBeNull();
  });

  it("gives a few options, each with why, never the same flights twice", () => {
    const list = shortlist([nonstopDear, nonstopDearResold, oneStopCheap, redEyeMid]);
    expect(list.length).toBe(3);
    expect(list.map((f) => f.id)).not.toContain("o-ac-resold");
    expect(list.find((f) => f.id === "o-cheap")!.why).toContain("cheapest");
    expect(list.find((f) => f.why.includes("fastest"))).toBeTruthy();
    expect(list.find((f) => f.why.includes("cheapest nonstop"))!.stops).toBe(0);
    for (const f of list) expect(f.why.length).toBeGreaterThan(0);
  });

  it("with children, the red-eye that lands back at dawn isn't the best all-round", () => {
    const best = (kids: boolean) => shortlist([nonstopDear, redEyeMid], { kids })[0];
    expect(best(false).id).toBe("o-redeye"); // cheaper, same length
    expect(best(true).id).toBe("o-ac");       // 5:30 am departure home with kids
  });

  it("caps at five and at what was asked for", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...oneStopCheap, id: `o${i}`, total_amount: String(4100 + i * 50), slices: oneStopCheap.slices.map((s) => ({ ...s, segments: s.segments.map((g) => ({ ...g, marketing_carrier_flight_number: `${g.marketing_carrier_flight_number}${i}` })) })) }));
    expect(shortlist(many).length).toBe(5);
    expect(shortlist(many, { max: 2 }).length).toBe(2);
    expect(shortlist([])).toEqual([]);
  });

  it("says a way in one line", () => {
    expect(wayLine(toOption(nonstopDear)!.ways[0])).toBe("YYZ 18:30 → FCO 09:05 (+1) · 8 h 35 m · nonstop · AC890");
    expect(wayLine(toOption(oneStopCheap)!.ways[0])).toBe("YYZ 17:00 → FCO 10:30 (+1) · 11 h 30 m · 1 stop (MUC) · LH471, LH1866");
  });
});
