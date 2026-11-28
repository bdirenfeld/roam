import { describe, it, expect, vi, afterEach } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { importGooglePlace } from "./importPlace";

afterEach(() => vi.unstubAllGlobals());
const google = (result: unknown, status = "OK") => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status, result }))));

describe("one Google place into your places (28 Nov 2026, shared by bulk-import and the connector)", () => {
  it("a place you have is reused with no call to Google", async () => {
    google({});
    const db = fakeDb({ places: [{ id: "p1", user_id: "u", google_place_id: "g1", title: "Vivoli", lat: 1, lng: 2, address: "Firenze" }] }) as never;
    expect(await importGooglePlace(db, "u", "g1", "k", null)).toMatchObject({ place_id: "p1", created: false });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("a new one is fetched, categorised (or given the defaults) and saved as yours", async () => {
    google({ name: "Uffizi Gallery", formatted_address: "Firenze", types: ["museum"], geometry: { location: { lat: 43.7, lng: 11.2 } } });
    const db = fakeDb() as never;
    const r = await importGooglePlace(db, "u", "g2", "k", null);
    expect(r).toMatchObject({ created: true, title: "Uffizi Gallery", lat: 43.7 });
    const h = await importGooglePlace(fakeDb() as never, "u", "g3", "k", { type: "logistics", sub_type: "hotel" });
    expect("place_id" in h).toBe(true);
  });
  it("Google not finding it is a reason, not a crash", async () => {
    google(null, "NOT_FOUND");
    expect(await importGooglePlace(fakeDb() as never, "u", "gx", "k", null)).toEqual({ google_place_id: "gx", reason: "google_places_404" });
  });
});
