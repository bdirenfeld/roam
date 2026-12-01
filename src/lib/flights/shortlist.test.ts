import { describe, it, expect } from "vitest";
import { shortlist, wayLine, makeWay, type FlightOption } from "./shortlist";

// One round trip YYZ ⇄ FCO.
type Seg = [string, string, string, string, string]; // from, to, departs, arrives, flight
const way = (segs: Seg[], minutes: number) => makeWay(segs.map(([from, to, departs, arrives, flight]) => ({ from, to, departs, arrives, flight })), minutes);
const opt = (id: string, price: number, out: Seg[], back: Seg[], mins: [number, number]): FlightOption => {
  const ways = [way(out, mins[0]), way(back, mins[1])];
  return { id, price, currency: "CAD", airline: out[0][4].startsWith("AC") ? "Air Canada" : "ITA Airways", ways, minutes: mins[0] + mins[1], stops: Math.max(...ways.map((w) => w.stops)), why: [] };
};

const nonstopDear = opt("o-ac", 6200, [["YYZ", "FCO", "2027-08-26T18:30:00", "2027-08-27T09:05:00", "AC890"]], [["FCO", "YYZ", "2027-09-05T11:00:00", "2027-09-05T14:40:00", "AC891"]], [515, 580]);
const nonstopDearResold = { ...nonstopDear, id: "o-ac-resold", price: 6400 };
const oneStopCheap = opt("o-cheap", 4100, [["YYZ", "MUC", "2027-08-26T17:00:00", "2027-08-27T07:00:00", "LH471"], ["MUC", "FCO", "2027-08-27T09:00:00", "2027-08-27T10:30:00", "LH1866"]], [["FCO", "MUC", "2027-09-05T06:00:00", "2027-09-05T07:30:00", "LH1867"], ["MUC", "YYZ", "2027-09-05T09:00:00", "2027-09-05T12:00:00", "LH470"]], [690, 720]);
const redEyeMid = opt("o-redeye", 5000, [["YYZ", "FCO", "2027-08-26T23:30:00", "2027-08-27T14:00:00", "AZ611"]], [["FCO", "YYZ", "2027-09-05T05:30:00", "2027-09-05T09:30:00", "AZ610"]], [510, 600]);

describe("flights that make sense for a trip (1 Dec 2026)", () => {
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
    expect(best(false).id).toBe("o-redeye"); // cheaper, about as long
    expect(best(true).id).toBe("o-ac");       // 5:30 am departure home with kids
  });

  it("caps at five and at what was asked for, and drops priceless results", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...oneStopCheap, id: `o${i}`, price: 4100 + i * 50, ways: oneStopCheap.ways.map((w) => ({ ...w, flights: w.flights.map((f) => `${f}${i}`) })) }));
    expect(shortlist(many).length).toBe(5);
    expect(shortlist(many, { max: 2 }).length).toBe(2);
    expect(shortlist([])).toEqual([]);
    expect(shortlist([{ ...nonstopDear, price: 0 }])).toEqual([]);
  });

  it("says a way in one line", () => {
    expect(wayLine(nonstopDear.ways[0])).toBe("YYZ 18:30 → FCO 09:05 (+1) · 8 h 35 m · nonstop · AC890");
    expect(wayLine(oneStopCheap.ways[0])).toBe("YYZ 17:00 → FCO 10:30 (+1) · 11 h 30 m · 1 stop (MUC) · LH471, LH1866");
  });
});
