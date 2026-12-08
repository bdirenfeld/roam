import { describe, it, expect } from "vitest";
import { fakeDb } from "@/testing/fakeDb";
import { loadCheckInput } from "./load";

const seed = (cards: Record<string, unknown>[] = []) => fakeDb({
  users: [{ id: "me", home_airport: "YYZ", home_country: "Canada", passport_country: "Canada" }],
  trips: [
    { id: "t1", user_id: "me", destination: "Tuscany, Italy", start_date: "2027-08-24", end_date: "2027-09-05", party_size: 7, party_ages: [43, 40, 70, 70, 10, 8, 5], booking_checklist: null, cruise: null },
    { id: "t2", user_id: "someone", destination: "Paris", start_date: "2027-01-01", end_date: "2027-01-03", party_size: 2, party_ages: null, booking_checklist: null, cruise: null },
  ],
  days: [{ id: "d1", trip_id: "t1", date: "2027-08-24" }, { id: "d2", trip_id: "t1", date: "2027-08-25" }],
  places: [{ id: "p1", title: "YYZ Terminal 1", sub_type: "flight_arrival", address: "Mississauga" }],
  cards,
  people: [{ trip_id: "t1", birthdate: "1984-04-03" }],
  find_cache: [{ key: "airports|tuscany, italy", results: { airports: ["FLR", "PSA"] } }],
});

describe("loadCheckInput (the checklist's data, for the connector)", () => {
  it("reads the trip, its days, home and people for its owner", async () => {
    const got = await loadCheckInput(seed() as never, "t1", "me");
    expect(got!.input.home).toEqual({ airport: "YYZ", country: "Canada", passport: "Canada" });
    expect(got!.input.days.map((d) => d.date)).toEqual(["2027-08-24", "2027-08-25"]);
    expect(got!.input.birthdates).toEqual(["1984-04-03"]);
  });
  it("never gives anyone else's trip", async () => {
    expect(await loadCheckInput(seed() as never, "t2", "me")).toBeNull();
    expect(await loadCheckInput(seed() as never, "nope", "me")).toBeNull();
  });
  it("with no flight codes on the days, the arrival airports come from the cache (no Claude call)", async () => {
    expect((await loadCheckInput(seed() as never, "t1", "me"))!.input.airports).toEqual(["FLR", "PSA"]);
  });
  it("with flight codes on the days, the cache is not needed", async () => {
    const got = await loadCheckInput(seed([{ id: "c1", trip_id: "t1", day_id: "d1", place_id: "p1", status: "in_itinerary", confirmed: false, start_time: "19:00:00", end_time: "11:30:00", details: { origin_airport: "YYZ", arriving_at: "PSA" } }]) as never, "t1", "me");
    expect(got!.input.airports).toBeNull();
    expect(got!.input.cards).toHaveLength(1);
  });
});
