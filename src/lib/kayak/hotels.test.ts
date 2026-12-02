import { describe, it, expect } from "vitest";
import { hotelRooms, hotelOptions, pickHotels, cheapestRate, type KayakHotelList, type KayakHotelDetail, type HotelOption } from "./hotels";
// From a real KAYAK sandbox search near Rome, 10–14 Mar 2027, two adults and two children (1 Dec 2026; mocked).
import list from "./hotelsSample.json";
import detail from "./hotelSample.json";

const h = (key: string, nightly: number, rating: number | null, reviews: number, stars: number | null): HotelOption =>
  ({ key, name: key, address: null, lat: null, lng: null, stars, rating, reviews, nightly, photo: null, why: [] });

describe("KAYAK hotels (1 Dec 2026)", () => {
  it("says who's staying in KAYAK's rooms format, splitting the party across rooms", () => {
    expect(hotelRooms(2, [9, 7])).toBe("2:9,7");
    expect(hotelRooms(3, [])).toBe("3");
    expect(hotelRooms(4, [9, 7, 1], 2)).toBe("2:9,1|2:7");
    expect(hotelRooms(1, [5], 3)).toBe("1:5"); // never a room without an adult
  });

  it("reads a real list: name, stars, guest rating, nightly price; drops the sandbox's placeholder photo", () => {
    const all = hotelOptions(list as KayakHotelList);
    expect(all).toHaveLength(6);
    expect(all[0]).toMatchObject({ key: "khotel:84715", name: "Hotel Alpi", stars: 4, rating: 8.8, reviews: 1637, nightly: 197, photo: null });
  });

  it("picks a few with why: best all-round, cheapest, best rated — and a high score on a handful of reviews doesn't win", () => {
    const picks = pickHotels([h("cheap", 120, 7.2, 400, 3), h("great", 150, 9.1, 900, 4), h("lucky", 140, 9.9, 4, 4), h("dear", 400, 9.0, 300, 5)]);
    expect(picks.find((p) => p.key === "cheap")!.why).toContain("cheapest");
    expect(picks.find((p) => p.why.includes("best rated"))!.key).toBe("great");
    expect(picks[0].key).toBe("great"); // best all-round: a little dearer, much better liked
    expect(pickHotels([h("a", 100, 8, 100, 3), h("b", 200, 8, 100, 5)], { minStars: 4 }).map((p) => p.key)).toEqual(["b"]);
    expect(pickHotels([])).toEqual([]);
    expect(pickHotels(Array.from({ length: 9 }, (_, i) => h(`k${i}`, 100 + i, 8, 100, 4)), { max: 3 })).toHaveLength(3);
  });

  it("takes a hotel's cheapest rate for the stay, with its room, seller and booking link", () => {
    expect(cheapestRate(detail as KayakHotelDetail)).toEqual({ total: 713, room: "Family Room - Free Wi-Fi", freeCancellation: true, payLater: false, url: "https://affiliates.kayak.com/sandbox-clickout", seller: "Trip.com" });
    expect(cheapestRate({ results: [] })).toBeNull();
  });
});
