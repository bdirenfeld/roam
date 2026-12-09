import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { callTool, toolList } from "./tools";
import hotelList from "@/lib/kayak/hotelsSample.json";
import hotelDetail from "@/lib/kayak/hotelSample.json";
import cars from "@/lib/kayak/carsSample.json";

vi.mock("@/lib/unsplash", () => ({ fetchAndStoreCover: async () => null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no admin in tests"); } }));

// Tuscany for five (three children), a flight card landing in Pisa (1 Dec 2026).
const seed = () => fakeDb({
  users: [{ id: "brennan", has_paid: true, home_airport: "YYZ" }],
  trips: [
    { id: "tus", user_id: "brennan", title: "Tuscany", destination: "Tuscany, Italy", destination_lat: 43.8, destination_lng: 10.5, start_date: "2027-08-27", end_date: "2027-09-05", party_size: 5, party_ages: [9, 7, 1] },
    { id: "rome", user_id: "brennan", title: "Rome", destination: "Rome, Italy", destination_lat: null, destination_lng: null, start_date: "2027-03-10", end_date: "2027-03-14", party_size: 2 },
    { id: "theirs", user_id: "stranger", title: "Their trip", destination: "Paris", destination_lat: 48.8, destination_lng: 2.3, start_date: "2027-01-01", end_date: "2027-01-03", party_size: 2 },
  ],
  cards: [{ id: "c-fly", trip_id: "tus", day_id: null, place_id: null, status: "interested", details: { origin_airport: "YYZ", arriving_at: "PSA" }, confirmed: false }],
});

let db: ReturnType<typeof seed>;
let sent: { url: string; body: Record<string, unknown> | null; headers: Record<string, string> }[];
const ctx = () => ({ db: db as never, userId: "brennan", key: "test-key", clientIp: "203.0.113.7" });

beforeEach(() => {
  db = seed();
  sent = [];
  vi.stubEnv("ROAM_FLIGHT_SEARCH", "on");
  vi.stubEnv("KAYAK_API_KEY", "kayak-test-key");
  let hotelCalls = 0;
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL, init?: RequestInit) => {
    const url = String(u);
    sent.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null, headers: (init?.headers ?? {}) as Record<string, string> });
    if (url.includes("/autocomplete/v1/hotels")) return new Response(JSON.stringify({ results: [{ entityKey: "kplace:42802" }] }));
    if (url.includes("/autocomplete/v1/cars")) return new Response(JSON.stringify({ results: [{ primaryPlaceType: "city", cityId: 25465 }] }));
    if (url.includes("/api/3.0/hotels?")) return new Response(JSON.stringify(++hotelCalls === 1 ? { isComplete: false, results: [] } : hotelList));
    if (url.includes("/api/3.0/hotel?")) return new Response(JSON.stringify(hotelDetail));
    if (url.includes("/search/car/v1/poll") && !url.includes("cluster=")) return new Response(JSON.stringify({ searchId: "c1", cluster: "2", status: "first-phase", results: [] }));
    if (url.includes("/search/car/v1/poll")) return new Response(JSON.stringify({ ...cars, searchId: "c1", cluster: "2" }));
    return new Response(JSON.stringify({ status: 404, errorCode: "NOPE" }), { status: 404 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("search_hotels and search_cars (1 Dec 2026, KAYAK)", () => {
  it("are behind the same switch as flights: not offered, not callable, when it's off", async () => {
    expect(toolList().map((t) => t.name)).toEqual(expect.arrayContaining(["search_flights", "search_hotels", "search_cars"]));
    vi.stubEnv("ROAM_FLIGHT_SEARCH", "");
    expect(toolList().map((t) => t.name)).not.toContain("search_hotels");
    expect(toolList().map((t) => t.name)).not.toContain("search_cars");
    expect((await callTool(ctx(), "search_hotels", { trip_id: "tus" })).isError).toBe(true);
    expect((await callTool(ctx(), "search_cars", { trip_id: "tus" })).isError).toBe(true);
    expect(sent).toEqual([]);
  });

  it("hotels: searches at the trip's map point for its dates and party, then prices the few it shows for the whole stay", async () => {
    const r = await callTool(ctx(), "search_hotels", { trip_id: "tus" });
    expect(r.isError).toBe(false);
    const lists = sent.filter((s) => s.url.includes("/api/3.0/hotels?"));
    expect(lists).toHaveLength(2); // asked again until complete
    expect(lists[0].url).toContain("destination=klatlon%3A43.8%2C10.5&checkin=2027-08-27&checkout=2027-09-05&rooms=1%3A9%2C1%7C1%3A7");
    expect(lists[0].url).toMatch(/apiKey=kayak-test-key&userTrackId=[0-9a-f-]{36}$/);
    expect(lists[0].headers["x-original-client-ip"]).toBe("203.0.113.7");
    const out = JSON.parse(r.text);
    expect(out.search).toMatchObject({ nights: 9, guests: { adults: 2, children: [9, 7, 1] }, rooms: 2 }); // five people: two rooms
    expect(out.options.length).toBeGreaterThan(2);
    expect(sent.filter((s) => s.url.includes("/api/3.0/hotel?"))).toHaveLength(out.options.length); // one price check per hotel shown
    expect(out.options[0]).toMatchObject({
      price: { total: 713, per_night: 79, currency: "CAD" }, room: "Family Room - Free Wi-Fi", free_cancellation: true,
      book: { url: "https://affiliates.kayak.com/sandbox-clickout", seller: "Trip.com" },
      sandbox: true,
      add_stay: { check_in_date: "2027-08-27", check_out_date: "2027-09-05" },
    });
    expect(out.options[0].add_stay.query).toContain(out.options[0].name);
    expect(out.options[0].add_stay).not.toHaveProperty("cost");
    expect(out.sandbox).toBe(true);
    expect(out.note).toMatch(/^Sample prices from a test feed — not real/);
  });

  it("hotels: a trip with no map point is found by its name; min_stars filters", async () => {
    const r = await callTool(ctx(), "search_hotels", { trip_id: "rome", min_stars: 4 });
    expect(r.isError).toBe(false);
    expect(sent[0].url).toContain("/autocomplete/v1/hotels?searchTerm=Rome");
    const list = sent.find((s) => s.url.includes("/api/3.0/hotels?"))!;
    expect(list.url).toContain("destination=kplace%3A42802");
    expect(list.url).toContain("&starRating=4|5");
  });

  it("cars: picks up where the trip's flights land, for its dates, with seats for everyone", async () => {
    const r = await callTool(ctx(), "search_cars", { trip_id: "tus", pickup_time: "10:05" });
    expect(r.isError).toBe(false);
    const polls = sent.filter((s) => s.url.includes("/search/car/v1/poll"));
    expect(polls).toHaveLength(2);
    expect(polls[0].body).toMatchObject({
      searchStartParameters: { pickup: { location: { type: "airport", value: "PSA" }, date: "2027-08-27", hour: 10, minute: 0 }, dropoff: { date: "2027-09-05", hour: 10, minute: 0 } },
      resultParameters: { priceMode: "total" },
    });
    expect(polls[1].body).toMatchObject({ searchId: "c1" });
    const out = JSON.parse(r.text);
    expect(out.search.seats_needed).toBe(5);
    for (const o of out.options) expect(o.seats).toBeGreaterThanOrEqual(5);
    expect(out.options[0]).toMatchObject({ price: { currency: "USD" }, book: { url: "https://affiliates.kayak.com/sandbox-clickout" }, sandbox: true, add_car_rental: { pickup_date: "2027-08-27", dropoff_date: "2027-09-05" } });
    expect(out.options[0].add_car_rental).not.toHaveProperty("cost");
    expect(out.options[0].price.per_day).toBe(Math.round(out.options[0].price.total / 4)); // KAYAK's own day count
  });

  it("cars: a named town goes through KAYAK's car places; a town with no airport is a city pick-up", async () => {
    const r = await callTool(ctx(), "search_cars", { trip_id: "rome", pickup: "Rome" });
    expect(r.isError).toBe(false);
    expect(sent[0].url).toContain("/autocomplete/v1/cars?searchTerm=Rome");
    expect(sent.find((s) => s.url.includes("/poll"))!.body).toMatchObject({ searchStartParameters: { pickup: { location: { type: "city", value: "25465" } } } });
  });

  it("cars: seven seats when the biggest car seats 5 — no options, says so plainly, smaller cars flagged apart (2 Dec 2026)", async () => {
    const r = await callTool(ctx(), "search_cars", { trip_id: "tus", min_seats: 7 });
    expect(r.isError).toBe(false);
    const out = JSON.parse(r.text);
    expect(out.search.seats_needed).toBe(7);
    expect(out.options).toEqual([]);
    expect(out.note).toContain("No cars found that seat 7");
    expect(out.note).toContain("the biggest seating 5");
    expect(out.under_capacity.length).toBeGreaterThan(0);
    for (const c of out.under_capacity) {
      expect(c).toMatchObject({ under_capacity: true, seats_short: 7 - c.seats });
      expect(c.why).toMatch(/^UNDER CAPACITY/);
      expect(c.seats).toBeLessThan(7);
      expect(c.bags).not.toBeUndefined();
      expect(c.add_car_rental).toBeUndefined();
    }
    expect((await callTool(ctx(), "search_cars", { trip_id: "tus", seats_needed: 7 })).isError).toBe(true); // a wrong name is refused, not ignored
  });

  it("never searches someone else's trip", async () => {
    expect((await callTool(ctx(), "search_hotels", { trip_id: "theirs" })).isError).toBe(true);
    expect((await callTool(ctx(), "search_cars", { trip_id: "theirs" })).isError).toBe(true);
    expect(sent).toEqual([]);
  });
});
