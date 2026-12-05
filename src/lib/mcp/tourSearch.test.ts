import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { callTool, toolList } from "./tools";
import sample from "@/lib/viator/freetextSample.json";

vi.mock("@/lib/unsplash", () => ({ fetchAndStoreCover: async () => null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no admin in tests"); } }));

const seed = () => fakeDb({
  users: [{ id: "brennan", has_paid: true }],
  trips: [
    { id: "tus", user_id: "brennan", title: "Tuscany", destination: "Florence, Italy", destination_lat: 43.8, destination_lng: 11.2, start_date: "2027-08-27", end_date: "2027-09-05", party_size: 5 },
    { id: "theirs", user_id: "stranger", title: "Their trip", destination: "Paris", destination_lat: 48.8, destination_lng: 2.3, start_date: "2027-01-01", end_date: "2027-01-03", party_size: 2 },
  ],
});

let db: ReturnType<typeof seed>;
let sent: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[];
const ctx = () => ({ db: db as never, userId: "brennan", key: "test-key" });

beforeEach(() => {
  db = seed();
  sent = [];
  vi.stubEnv("VIATOR_API_KEY", "viator-test-key");
  vi.stubGlobal("fetch", vi.fn(async (u: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    sent.push({ url: String(u), body, headers: (init?.headers ?? {}) as Record<string, string> });
    const kind = (body.searchTypes as { searchType: string }[])[0].searchType;
    if (kind === "DESTINATIONS") return new Response(JSON.stringify({ destinations: { totalCount: 1, results: [{ id: 519, name: "Florence" }] } }));
    return new Response(JSON.stringify(sample));
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("search_tours (2 Dec 2026, Viator)", () => {
  it("is offered only when the Viator key is set", async () => {
    expect(toolList().map((t) => t.name)).toContain("search_tours");
    vi.stubEnv("VIATOR_API_KEY", "");
    expect(toolList().map((t) => t.name)).not.toContain("search_tours");
    expect((await callTool(ctx(), "search_tours", { trip_id: "tus" })).isError).toBe(true);
  });

  it("finds the trip's destination, then its tours on the trip's dates in CAD, with Viator's headers", async () => {
    const r = await callTool(ctx(), "search_tours", { trip_id: "tus", query: "boat", max_hours: 4 });
    expect(r.isError).toBeFalsy();
    expect(sent.map((s) => s.url)).toEqual(["https://api.viator.com/partner/search/freetext", "https://api.viator.com/partner/search/freetext"]);
    expect(sent[0].body.searchTerm).toBe("Florence");
    expect(sent[1].body).toMatchObject({ searchTerm: "boat", currency: "CAD", productFiltering: { destination: "519", dateRange: { from: "2027-08-27", to: "2027-09-05" }, durationInMinutes: { from: 0, to: 240 } } });
    expect(sent[1].headers).toMatchObject({ "exp-api-key": "viator-test-key", accept: "application/json;version=2.0" });
    const out = JSON.parse(r.text);
    expect(out.search).toMatchObject({ query: "boat", near: "Florence", from_date: "2027-08-27", to_date: "2027-09-05" });
    expect(out.options.length).toBe(3);
    const first = out.options[0];
    expect(first.book.url).toBe(sample.products.results[0].productUrl); // the affiliate link, unchanged
    expect(first.price).toMatchObject({ from_per_person: 990, party_estimate: 4950 });
    expect(first.add_tour).toMatchObject({ title: "Sunset Cruise & Manta Night Snorkeling Charter", near: "Florence", cost: 990, cost_per: "person" });
  });

  it("with no query, searches the place's best overall; near overrides the destination", async () => {
    await callTool(ctx(), "search_tours", { trip_id: "tus", near: "Siena" });
    expect(sent[0].body.searchTerm).toBe("Siena");
    expect(sent[1].body.searchTerm).toBe("Siena");
  });

  it("says when Viator fails, and never searches someone else's trip", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "UNAUTHORIZED", message: "Invalid API key" }), { status: 401 })));
    const r = await callTool(ctx(), "search_tours", { trip_id: "tus" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/Viator didn't answer \(Invalid API key\)/);
    expect((await callTool(ctx(), "search_tours", { trip_id: "theirs" })).isError).toBe(true);
  });

  it("checks its dates", async () => {
    expect((await callTool(ctx(), "search_tours", { trip_id: "tus", from_date: "Aug 27" })).isError).toBe(true);
    expect((await callTool(ctx(), "search_tours", { trip_id: "tus", from_date: "2027-09-05", to_date: "2027-08-27" })).isError).toBe(true);
  });
});
