import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { passengers, flightSearchOn, markSample, SAMPLE_LINE } from "./flightSearch";
import { callTool, toolList } from "./tools";
import sample from "@/lib/flights/kayakSample.json";

vi.mock("@/lib/unsplash", () => ({ fetchAndStoreCover: async () => null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no admin in tests"); } }));

// Tuscany for five (two kids… three), and a flight card already landing in Pisa (1 Dec 2026).
const seed = () => fakeDb({
  users: [{ id: "brennan", has_paid: true, home_airport: "YYZ" }],
  trips: [
    { id: "tus", user_id: "brennan", title: "Tuscany", destination: "Tuscany, Italy", destination_lat: 43.8, destination_lng: 10.5, start_date: "2027-08-27", end_date: "2027-09-05", party_size: 5, party_ages: [9, 7, 1] },
    { id: "rome", user_id: "brennan", title: "Rome", destination: "Rome, Italy", destination_lat: 41.9, destination_lng: 12.5, start_date: "2027-03-10", end_date: "2027-03-20", party_size: 2 },
    { id: "theirs", user_id: "stranger", title: "Their trip", destination: "Paris", destination_lat: 48.8, destination_lng: 2.3, start_date: "2027-01-01", end_date: "2027-01-02", party_size: 2 },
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
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL, init?: RequestInit) => {
    const url = String(u);
    sent.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null, headers: (init?.headers ?? {}) as Record<string, string> });
    if (url.includes("/autocomplete/")) return new Response(JSON.stringify({ results: [{ primaryPlaceType: "city", iataCode: "ROM" }, { primaryPlaceType: "airport", iataCode: "CIA" }] }));
    if (url.includes("/search/flight/v1/poll") && !url.includes("cluster=")) return new Response(JSON.stringify({ searchId: "s1", cluster: "4", status: "first-phase", results: [] }));
    if (url.includes("/search/flight/v1/poll")) return new Response(JSON.stringify({ ...sample, searchId: "s1", cluster: "4" }));
    return new Response(JSON.stringify({ status: 404, errorCode: "NOPE" }), { status: 404 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("markSample (9 Dec 2026): sandbox prices are never passed off as real", () => {
  const result = () => ({ options: [{ price: { total: 447 }, add_flight: [{ from_airport: "YYZ", cost: 447, currency: "USD" }, { from_airport: "FCO" }] }], note: "Prices from KAYAK." });
  it("production results pass through untouched, price on the first way only", () => {
    const r = markSample(result(), false);
    expect(r).toEqual(result());
    expect(r.options[0].add_flight).toEqual([{ from_airport: "YYZ", cost: 447, currency: "USD" }, { from_airport: "FCO" }]);
  });
  it("a sandbox result says so on the result, each option and the note, and drops the add_* price", () => {
    const r = markSample({ ...result(), under_capacity: [{ price: { total: 9 }, add_car_rental: { cost: 9, cost_per: "party" } }] }, true);
    expect(r.sandbox).toBe(true);
    expect(r.options[0]).toMatchObject({ sandbox: true, price: { total: 447, sample: SAMPLE_LINE }, add_flight: [{ from_airport: "YYZ" }, { from_airport: "FCO" }] });
    expect(r.options[0].add_flight[0]).not.toHaveProperty("cost");
    expect(r.under_capacity![0]).toMatchObject({ sandbox: true, add_car_rental: {} });
    expect(r.note).toBe(`${SAMPLE_LINE} Never show these prices to the traveller as real. Prices from KAYAK.`);
    expect(SAMPLE_LINE).toMatch(/not real; use get_booking_links for real prices/);
  });
});

describe("search_flights (1 Dec 2026, KAYAK)", () => {
  it("is off — not offered, not callable — unless switched on with a KAYAK key", async () => {
    expect(flightSearchOn({})).toBe(false);
    expect(flightSearchOn({ ROAM_FLIGHT_SEARCH: "on" })).toBe(false);
    expect(flightSearchOn({ ROAM_FLIGHT_SEARCH: "true", KAYAK_API_KEY: "k" })).toBe(false);
    expect(flightSearchOn({ ROAM_FLIGHT_SEARCH: "on", KAYAK_API_KEY: "k" })).toBe(true);
    vi.stubEnv("ROAM_FLIGHT_SEARCH", "");
    expect(toolList().map((t) => t.name)).not.toContain("search_flights");
    expect((await callTool(ctx(), "search_flights", { trip_id: "tus" })).isError).toBe(true);
    expect(sent).toEqual([]);
  });

  it("fills the search from the trip, polls until complete, and hands back options with a booking link", async () => {
    const r = await callTool(ctx(), "search_flights", { trip_id: "tus" });
    expect(r.isError).toBe(false);
    const polls = sent.filter((s) => s.url.includes("/search/flight/v1/poll"));
    expect(polls).toHaveLength(2);
    expect(polls[0].url).toMatch(/^https:\/\/sandbox-en-us\.kayakaffiliates\.com\/i\/api\/affiliate\/search\/flight\/v1\/poll\?apiKey=kayak-test-key&userTrackId=[0-9a-f-]{36}$/);
    expect(polls[0].headers["x-original-client-ip"]).toBe("203.0.113.7");
    expect(polls[0].headers["user-agent"]).toMatch(/^Mozilla\/5\.0 \(compatible; RoamTripPlanner/);
    expect(polls[0].body).toMatchObject({
      searchStartParameters: {
        cabin: "economy", passengers: ["ADT", "ADT", "CHD", "CHD", "INL"],
        legs: [{ origin: { airports: ["YYZ"] }, destination: { airports: ["PSA"] }, date: "2027-08-27" }, { origin: { airports: ["PSA"] }, destination: { airports: ["YYZ"] }, date: "2027-09-05" }],
      },
      resultParameters: { priceMode: "total" },
    });
    expect(polls[1].url).toContain("cluster=4");
    expect(polls[1].body).toMatchObject({ searchId: "s1" });
    const out = JSON.parse(r.text);
    expect(out.offers_seen).toBe(4);
    expect(out.options.length).toBeGreaterThan(1);
    const cheapest = out.options.find((o: { why: string }) => o.why.includes("cheapest"));
    expect(cheapest).toMatchObject({ price: { total: 447, per_person: 89, currency: "USD" }, book: { url: "https://affiliates.kayak.com/sandbox-clickout", seller: "Ovago" } });
    // The sandbox's prices are samples (9 Dec 2026): flagged on the result and each option, said first in
    // the note, and never carried into add_flight, so a made-up price can't land on a card.
    expect(out.sandbox).toBe(true);
    expect(cheapest.sandbox).toBe(true);
    expect(cheapest.price.sample).toBe(SAMPLE_LINE);
    expect(cheapest.add_flight[0]).toMatchObject({ from_airport: "YYZ", to_airport: "FCO" });
    expect(cheapest.add_flight[0]).not.toHaveProperty("cost");
    expect(out.note.startsWith(SAMPLE_LINE)).toBe(true);
    expect(out.note).toMatch(/Nothing is booked/);
  });

  it("with no flight card, finds the airport by the destination's name (an airport, not a city code)", async () => {
    const r = await callTool(ctx(), "search_flights", { trip_id: "rome", nonstop_only: true });
    expect(r.isError).toBe(false);
    expect(sent[0].url).toContain("/autocomplete/v1/flights?searchTerm=Rome&apiKey=kayak-test-key");
    const start = sent.find((s) => s.url.includes("/poll"))!;
    expect(start.body).toMatchObject({ searchStartParameters: { legs: [{ destination: { airports: ["CIA"] } }, {}] }, resultParameters: { maxStops: 0 } });
    expect(JSON.parse(r.text).search).toMatchObject({ from: "YYZ", to: "CIA" });
  });

  it("says when KAYAK refuses, instead of returning nothing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: 401, errorCode: "INVALID_API_KEY", errorMessage: "Invalid API key: x" }), { status: 401 })));
    const r = await callTool(ctx(), "search_flights", { trip_id: "tus" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Invalid API key/);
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
