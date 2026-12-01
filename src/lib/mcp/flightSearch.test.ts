import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { passengers, flightSearchOn } from "./flightSearch";
import { callTool, toolList } from "./tools";

vi.mock("@/lib/unsplash", () => ({ fetchAndStoreCover: async () => null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no admin in tests"); } }));

// Tuscany for five (two kids), and a flight card already landing in Pisa (1 Dec 2026).
const seed = () => fakeDb({
  users: [{ id: "brennan", has_paid: true, home_airport: "YYZ" }],
  trips: [
    { id: "tus", user_id: "brennan", title: "Tuscany", destination: "Tuscany, Italy", destination_lat: 43.8, destination_lng: 10.5, start_date: "2027-08-27", end_date: "2027-09-05", party_size: 5, party_ages: [9, 7, 4] },
    { id: "theirs", user_id: "stranger", title: "Their trip", destination: "Paris", destination_lat: 48.8, destination_lng: 2.3, start_date: "2027-01-01", end_date: "2027-01-02", party_size: 2 },
  ],
  cards: [{ id: "c-fly", trip_id: "tus", day_id: null, place_id: null, status: "interested", details: { origin_airport: "YYZ", arriving_at: "PSA" }, confirmed: false }],
});

const OFFER = {
  id: "off_1", total_amount: "7310.40", total_currency: "CAD", owner: { name: "Air Canada" },
  slices: [
    { duration: "PT9H05M", segments: [{ departing_at: "2027-08-27T18:00:00", arriving_at: "2027-08-28T09:05:00", origin: { iata_code: "YYZ" }, destination: { iata_code: "PSA" }, marketing_carrier: { iata_code: "AC" }, marketing_carrier_flight_number: "898" }] },
    { duration: "PT10H", segments: [{ departing_at: "2027-09-05T11:00:00", arriving_at: "2027-09-05T15:00:00", origin: { iata_code: "PSA" }, destination: { iata_code: "YYZ" }, marketing_carrier: { iata_code: "AC" }, marketing_carrier_flight_number: "899" }] },
  ],
};

let db: ReturnType<typeof seed>;
let sent: { url: string; body: Record<string, unknown> | null; headers: Record<string, string> }[];
const ctx = () => ({ db: db as never, userId: "brennan", key: "test-key" });

beforeEach(() => {
  db = seed();
  sent = [];
  vi.stubEnv("ROAM_FLIGHT_SEARCH", "on");
  vi.stubEnv("DUFFEL_ACCESS_TOKEN", "duffel_test_x");
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL, init?: RequestInit) => {
    sent.push({ url: String(u), body: init?.body ? JSON.parse(String(init.body)) : null, headers: (init?.headers ?? {}) as Record<string, string> });
    if (String(u).includes("/air/offer_requests")) return new Response(JSON.stringify({ data: { offers: [OFFER] } }));
    return new Response(JSON.stringify({ errors: [{ message: "nope" }] }), { status: 404 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("search_flights (1 Dec 2026)", () => {
  it("is off — not offered, not callable — unless switched on with a Duffel token", async () => {
    expect(flightSearchOn({})).toBe(false);
    expect(flightSearchOn({ ROAM_FLIGHT_SEARCH: "on" })).toBe(false);
    expect(flightSearchOn({ ROAM_FLIGHT_SEARCH: "true", DUFFEL_ACCESS_TOKEN: "t" })).toBe(false);
    vi.stubEnv("ROAM_FLIGHT_SEARCH", "");
    expect(toolList().map((t) => t.name)).not.toContain("search_flights");
    expect((await callTool(ctx(), "search_flights", { trip_id: "tus" })).isError).toBe(true);
    expect(sent).toEqual([]);
  });

  it("fills the search from the trip: home airport, where it lands, its dates, the party with the kids by age", async () => {
    const r = await callTool(ctx(), "search_flights", { trip_id: "tus" });
    expect(r.isError).toBe(false);
    const req = sent.find((s) => s.url.includes("/air/offer_requests"))!;
    expect(req.headers["duffel-version"]).toBe("v2");
    expect(req.body).toEqual({ data: {
      slices: [{ origin: "YYZ", destination: "PSA", departure_date: "2027-08-27" }, { origin: "PSA", destination: "YYZ", departure_date: "2027-09-05" }],
      passengers: [{ type: "adult" }, { type: "adult" }, { age: 9 }, { age: 7 }, { age: 4 }], cabin_class: "economy",
    } });
    const out = JSON.parse(r.text);
    expect(out.options[0]).toMatchObject({ airline: "Air Canada", price: { total: 7310, per_person: 1462, currency: "CAD" } });
    expect(out.options[0].ways[0]).toBe("YYZ 18:00 → PSA 09:05 (+1) · 9 h 05 m · nonstop · AC898");
    // Only the first way carries the price, so add_flight twice doesn't count it twice in the budget.
    expect(out.options[0].add_flight[0]).toMatchObject({ date: "2027-08-27", from_airport: "YYZ", to_airport: "PSA", depart_time: "18:00", arrive_time: "09:05", cost: 7310 });
    expect(out.options[0].add_flight[1]).not.toHaveProperty("cost");
    expect(out.note).toMatch(/Nothing is booked/);
  });

  it("never searches someone else's trip", async () => {
    const r = await callTool(ctx(), "search_flights", { trip_id: "theirs" });
    expect(r.isError).toBe(true);
    expect(sent).toEqual([]);
  });

  it("asks for an airport rather than guessing", async () => {
    db = fakeDb({ users: [{ id: "brennan" }], trips: [{ id: "tus", user_id: "brennan", destination: "Tuscany", start_date: "2027-08-27", end_date: "2027-09-05", party_size: 2 }] });
    const r = await callTool(ctx(), "search_flights", { trip_id: "tus" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/home airport/);
  });

  it("counts the party: adults are the rest of it, at most nine seats", () => {
    expect(passengers(5, [9, 7, 4])).toEqual([{ type: "adult" }, { type: "adult" }, { age: 9 }, { age: 7 }, { age: 4 }]);
    expect(passengers(null, null)).toEqual([{ type: "adult" }, { type: "adult" }]);
    expect(passengers(2, [30, 9])).toEqual([{ type: "adult" }, { age: 9 }]);
    expect(passengers(2, null, { adults: 1, child_ages: [5] })).toEqual([{ type: "adult" }, { age: 5 }]);
    expect(passengers(20, null).length).toBe(9);
  });
});
