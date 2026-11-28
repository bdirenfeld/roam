import { describe, it, expect, vi, afterEach } from "vitest";
import { lookupWays } from "./waysLookup";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => { throw new Error("no cache in tests"); } }));
afterEach(() => vi.unstubAllGlobals());

const T0 = 1_800_000_000;
const leg = (mins: number, steps: unknown[]) => ({ status: "OK", routes: [{ legs: [{ duration: { value: mins * 60 }, distance: { value: 1000 }, steps, departure_time: { value: T0 } }] }] });
const ride = (mins: number, type: string, to: string, dep: number) => ({ travel_mode: "TRANSIT", duration: { value: mins * 60 }, transit_details: { line: { vehicle: { type } }, departure_stop: { name: "a" }, arrival_stop: { name: to }, departure_time: { value: dep } } });

describe("the ways lookup shared by the travel card and the connector (28 Nov 2026)", () => {
  it("Villa to Florence: the drive, drive to Lucca + train, and the buses", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u: string | URL) => {
      const url = new URL(String(u));
      if (url.pathname.includes("nearbysearch")) return new Response(JSON.stringify({ results: [{ name: "Lucca", geometry: { location: { lat: 43.837, lng: 10.506 } } }] }));
      const mode = url.searchParams.get("mode"), origin = url.searchParams.get("origin")!;
      const fromLucca = origin.startsWith("43.837");
      if (mode === "driving") return new Response(JSON.stringify(leg(fromLucca ? 60 : url.searchParams.get("destination")!.startsWith("43.837") ? 13 : 76, [])));
      return new Response(JSON.stringify(fromLucca ? leg(81, [ride(81, "HEAVY_RAIL", "Firenze S.M.N.", T0)]) : leg(143, [ride(22, "BUS", "Lucca", T0 + 780), ride(57, "BUS", "Firenze T2", T0 + 3360)])));
    }));
    const a = await lookupWays({ from: { lat: 43.87, lng: 10.47 }, to: { lat: 43.776, lng: 11.248 }, fromTitle: "Villa Zambaldi", toTitle: "Firenze S.M.N.", wd: 6, hour: 8, key: "k" });
    expect(a.ways.map((w) => [w.kind, w.mins])).toEqual([["drive", 76], ["mix", 104], ["transit", 143]]);
    expect(a.ways[1].legs.map((l) => l.to.title)).toEqual(["Lucca", "Firenze S.M.N."]);
  });
});
