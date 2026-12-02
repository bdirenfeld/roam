import { describe, it, expect } from "vitest";
import { destinationQuery, toursQuery, tourOptions, pickTours, lengthText, type TourOption } from "./tours";
import sample from "./freetextSample.json";

describe("Viator free-text search (2 Dec 2026)", () => {
  // Viator's example (docs, __redoc_state) leaves out productUrl, which its schema lists; the link here
  // is shaped like the affiliate links its API sends (mcid, pid, medium=api).
  it("reads Viator's own example answer", () => {
    const all = tourOptions(sample);
    expect(all.length).toBe(3);
    expect(all[0]).toMatchObject({ code: "318847P2", price: 990, currency: "USD", length: "3 h", rating: 5, reviews: 1, freeCancellation: true, privateTour: true, likelyToSellOut: true, instant: true, rank: 0 });
    expect(all[0].url).toMatch(/^https:\/\/www\.viator\.com\//);
    expect(all[0].photo).toMatch(/720x480/);
    expect(all[0].summary.length).toBeLessThanOrEqual(221);
  });

  it("drops tours with no price or no link", () => {
    const r = { products: { results: [{ productCode: "A", title: "A", productUrl: "https://x", pricing: { summary: {} } }, { productCode: "B", title: "B", pricing: { summary: { fromPrice: 10 } } }] } };
    expect(tourOptions(r)).toEqual([]);
  });

  it("says how long a tour runs", () => {
    expect(lengthText({ fixedDurationInMinutes: 90 }).text).toBe("1 h 30 min");
    expect(lengthText({ fixedDurationInMinutes: 45 }).text).toBe("45 min");
    expect(lengthText({ variableDurationFromMinutes: 120, variableDurationToMinutes: 240 })).toEqual({ minutes: 180, text: "2–4 h" });
    expect(lengthText({ unstructuredDuration: "Flexible" })).toEqual({ minutes: null, text: "Flexible" });
    expect(lengthText(undefined)).toEqual({ minutes: null, text: null });
  });

  it("asks for a place's destination, then its tours on the trip's dates", () => {
    expect(destinationQuery("Florence").searchTypes[0].searchType).toBe("DESTINATIONS");
    const q = toursQuery({ term: "cooking class", destinationId: "519", from: "2027-08-27", to: "2027-09-05", currency: "CAD", maxMinutes: 240 });
    expect(q).toMatchObject({ searchTerm: "cooking class", currency: "CAD", productFiltering: { destination: "519", dateRange: { from: "2027-08-27", to: "2027-09-05" }, durationInMinutes: { from: 0, to: 240 } } });
    expect(q.searchTypes).toEqual([{ searchType: "PRODUCTS", pagination: { start: 1, count: 50 } }]);
    expect(toursQuery({ term: "x", destinationId: null, from: "a", to: "b", currency: "CAD" }).productFiltering).not.toHaveProperty("destination");
  });
});

const tour = (code: string, o: Partial<TourOption>): TourOption => ({
  code, title: code, summary: "", rating: 4.8, reviews: 500, minutes: 180, length: "3 h", price: 100, wasPrice: null, currency: "CAD",
  url: `https://www.viator.com/${code}`, photo: null, freeCancellation: true, likelyToSellOut: false, privateTour: false, instant: true, rank: 0, why: [], ...o,
});

describe("pickTours", () => {
  const all = [
    tour("top", { rank: 0, rating: 4.6, reviews: 800, price: 120 }),
    tour("fluke", { rank: 1, rating: 5, reviews: 2, price: 20 }), // 5.0 on two reviews: not proven
    tour("loved", { rank: 2, rating: 4.95, reviews: 1500, price: 150 }),
    tour("busy", { rank: 3, rating: 4.5, reviews: 9000, price: 90 }),
    tour("cheap", { rank: 4, rating: 4.4, reviews: 300, price: 45 }),
    tour("private", { rank: 5, rating: 4.9, reviews: 60, price: 400, privateTour: true }),
    tour("more", { rank: 6, rating: 4.7, reviews: 100, price: 110 }),
  ];

  it("shows the top match, best rated, most booked, cheapest and a private one, each saying why", () => {
    const p = pickTours(all);
    expect(p.map((t) => [t.code, t.why.join(", ")])).toEqual([
      ["top", "Viator's top match"], ["loved", "best rated"], ["busy", "most booked"], ["cheap", "cheapest"], ["private", "private, just your group"],
    ]);
  });

  it("leaves out a 5.0 on two reviews while proven tours exist", () => {
    expect(pickTours(all, { max: 10 }).map((t) => t.code)).not.toContain("fluke");
  });

  it("falls back to unproven tours when there's nothing else", () => {
    expect(pickTours([tour("a", { reviews: 3 }), tour("b", { reviews: 1, rank: 1 })]).map((t) => t.code)).toEqual(["a", "b"]);
  });

  it("one tour that is several things says all of them, and the rest fill in by match", () => {
    const p = pickTours([tour("one", { rank: 0, reviews: 5000, rating: 4.9, price: 10 }), tour("two", { rank: 1, reviews: 50, rating: 4.4, price: 80 })]);
    expect(p[0].why).toEqual(["Viator's top match", "best rated", "most booked", "cheapest"]);
    expect(p[1].why).toEqual(["also a top match"]);
  });

  it("private_only keeps private tours, and max is honoured", () => {
    expect(pickTours(all, { privateOnly: true }).map((t) => t.code)).toEqual(["private"]);
    expect(pickTours(all, { max: 2 })).toHaveLength(2);
    expect(pickTours([])).toEqual([]);
  });
});
